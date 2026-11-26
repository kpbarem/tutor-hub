"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTutorAccountId } from "@/lib/get-tutor-account";
import { checkScheduleConflict } from "@/lib/check-schedule-conflict";
import { updateLessonInGoogle } from "@/lib/google-calendar";
import { sendEmail } from "@/lib/email";
import { createNotification } from "@/lib/create-notification";
import { formatInTimezone } from "@/lib/format-in-timezone";
import { extendDailyRoom } from "@/lib/daily";
import { removeLessonFromGoogle } from "@/lib/google-calendar";

export async function rescheduleLesson(lessonId: string, newStartsAtIso: string, newEndsAtIso: string) {
  const supabase = await createClient();
  const tutorAccountId = await getTutorAccountId(supabase);
  if (!tutorAccountId) return { success: false, message: "Not logged in" };

  const newStartsAt = new Date(newStartsAtIso);
  const newEndsAt = new Date(newEndsAtIso);
  if (Number.isNaN(newStartsAt.getTime()) || Number.isNaN(newEndsAt.getTime())) {
    console.error("rescheduleLesson got invalid dates:", newStartsAtIso, newEndsAtIso);
    return { success: false, message: "Invalid time." };
  }
  if (newStartsAt.getTime() < Date.now()) {
    return { success: false, message: "That time is in the past." };
  }

  const conflict = await checkScheduleConflict(supabase, tutorAccountId, newStartsAt, newEndsAt, lessonId);
  if (conflict) return { success: false, message: conflict };

  const { data: updatedLesson, error } = await supabase
    .from("lessons")
    .update({ starts_at: newStartsAtIso, ends_at: newEndsAtIso, reminder_sent_at: null })
    .eq("id", lessonId)
    .eq("tutor_account_id", tutorAccountId)
    .select("google_event_id, students(name, email, timezone, profile_id)")
    .single();

  if (error || !updatedLesson) {
    console.error("Failed to reschedule lesson:", error?.message ?? "no row returned — possible RLS gap");
    return { success: false, message: "Could not reschedule — please try again." };
  }
  console.log("Lesson rescheduled in database:", lessonId);

  const googleEventId = updatedLesson.google_event_id;
  const student = updatedLesson.students as unknown as {
    name: string;
    email: string;
    timezone: string;
    profile_id: string | null;
  } | null;

  // Slow side effects run AFTER the response is sent, so the drag feels instant.
  after(async () => {
    const adminClient = createAdminClient();
    try {
      const tasks: Promise<unknown>[] = [extendDailyRoom(lessonId, newEndsAt)];

      if (googleEventId) {
        tasks.push(updateLessonInGoogle(adminClient, tutorAccountId, googleEventId, newStartsAt, newEndsAt));
      }

      if (student) {
        const formattedTime = formatInTimezone(newStartsAt, student.timezone, {
          weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        });

        if (student.email) {
          tasks.push(
            sendEmail({
              to: student.email,
              subject: `Lesson rescheduled: ${formattedTime}`,
              html: `
                <p>Hi ${student.name},</p>
                <p>Your lesson was moved to a new time:</p>
                <p><strong>${formattedTime}</strong></p>
                <p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/portal">View in your student portal →</a></p>
              `,
            })
          );
        }

        if (student.profile_id) {
          tasks.push(
            createNotification(adminClient, student.profile_id, "lesson_rescheduled", `Your lesson was moved to ${formattedTime}`, "/portal/calendar")
          );
        }
      }

      await Promise.allSettled(tasks);
      console.log("Reschedule side effects finished for lesson", lessonId);
    } catch (err) {
      console.error("Reschedule side effects failed for lesson", lessonId, err);
    }
  });

  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard");
  return { success: true, message: "Lesson rescheduled." };
}

export async function cancelLessonAsTutor(lessonId: string) {
    const supabase = await createClient();
    const tutorAccountId = await getTutorAccountId(supabase);

    if (!tutorAccountId) {
        return {
            success: false,
            message: "Not logged in as a tutor.",
        };
    }

    const { data: lesson, error } = await supabase
        .from("lessons")
        .update({ status: "cancelled" })
        .eq("id", lessonId)
        .eq("tutor_account_id", tutorAccountId)
        .neq("status", "cancelled")
        .select(`
            google_event_id,
            starts_at,
            student_id,
            students(name, email, timezone, profile_id)
        `)
        .maybeSingle();

    if (error || !lesson) {
        console.error("Failed to cancel lesson:", error);

        return {
            success: false,
            message: "Could not cancel the lesson.",
        };
    }

    const student = lesson.students as unknown as {
        name: string;
        email: string;
        timezone: string;
        profile_id: string | null;
    } | null;

    after(async () => {
        try {
            const adminClient = createAdminClient();
            const tasks: Promise<unknown>[] = [];

            if (lesson.google_event_id) {
                tasks.push(
                    removeLessonFromGoogle(
                        adminClient,
                        tutorAccountId,
                        lesson.google_event_id
                    )
                );
            }

            if (student) {
                const formattedTime = formatInTimezone(
                    new Date(lesson.starts_at),
                    student.timezone || "UTC",
                    {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                    }
                );

                if (student.email) {
                    tasks.push(
                        sendEmail({
                            to: student.email,
                            subject: "Your lesson has been cancelled",
                            html: `
                                <p>Hi ${student.name},</p>
                                <p>Your tutor has cancelled your lesson scheduled for:</p>
                                <p><strong>${formattedTime}</strong></p>
                                <p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/portal">
                                    View your student portal →
                                </a></p>
                            `,
                        })
                    );
                }

                if (student.profile_id) {
                    tasks.push(
                        createNotification(
                            adminClient,
                            student.profile_id,
                            "lesson_cancelled",
                            `Your lesson on ${formattedTime} was cancelled.`,
                            "/portal/calendar"
                        )
                    );
                }
            }

            const results = await Promise.allSettled(tasks);

            for (const result of results) {
                if (result.status === "rejected") {
                    console.error(
                        "Cancellation side effect failed:",
                        result.reason
                    );
                }
            }
        } catch (err) {
            console.error("Cancellation side effects failed:", err);
        }
    });

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/calendar");
    revalidatePath(`/dashboard/students/${lesson.student_id}`);
    revalidatePath("/portal");
    revalidatePath("/portal/calendar");

    return {
        success: true,
        message: "Lesson cancelled.",
    };
}