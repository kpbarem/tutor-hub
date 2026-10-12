"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentRecord } from "@/lib/get-student-record";
import { checkScheduleConflict } from "@/lib/check-schedule-conflict";
import { updateLessonInGoogle } from "@/lib/google-calendar";
import { sendEmail } from "@/lib/email";
import { createNotification } from "@/lib/create-notification";
import { formatInTimezone } from "@/lib/format-in-timezone";
import { extendDailyRoom } from "@/lib/daily";

export async function rescheduleLessonAsStudent(lessonId: string, newStartsAtIso: string, newEndsAtIso: string) {
    const supabase = await createClient();
    const student = await getStudentRecord(supabase);
    if (!student) return { success: false, message: "Not logged in" };

    const newStartsAt = new Date(newStartsAtIso);
    const newEndsAt = new Date(newEndsAtIso);
    if (Number.isNaN(newStartsAt.getTime()) || Number.isNaN(newEndsAt.getTime())) {
        console.error("rescheduleLessonAsStudent got invalid dates:", newStartsAtIso, newEndsAtIso);
        return { success: false, message: "Invalid time." };
    }
    if (newStartsAt.getTime() < Date.now()) {
        return { success: false, message: "That time is in the past." };
    }

    // Admin client on purpose: RLS would only show this student THEIR lessons, hiding the
    // tutor's other students. The check only returns a generic message, so nothing leaks.
    const conflict = await checkScheduleConflict(createAdminClient(), student.tutor_account_id, newStartsAt, newEndsAt, lessonId);
    if (conflict) return { success: false, message: conflict };

    const { data: updatedLesson, error } = await supabase
        .from("lessons")
        .update({ starts_at: newStartsAtIso, ends_at: newEndsAtIso, reminder_sent_at: null })
        .eq("id", lessonId)
        .eq("student_id", student.id)
        .select("google_event_id, tutor_account_id")
        .single();

    if (error || !updatedLesson) {
        console.error("Student failed to reschedule lesson:", error?.message ?? "no row returned — possible RLS gap");
        return { success: false, message: "Could not reschedule — please try again." };
    }
    console.log("Lesson rescheduled by student:", lessonId);

    const studentName = student.name;
    const tutorAccountId = updatedLesson.tutor_account_id;
    const googleEventId = updatedLesson.google_event_id;

    after(async () => {
        const adminClient = createAdminClient();
        try {
            const googleTask = googleEventId
                ? updateLessonInGoogle(adminClient, tutorAccountId, googleEventId, newStartsAt, newEndsAt)
                : Promise.resolve();

            const notifyTask = (async () => {
                const { data: tutorAccount } = await adminClient
                    .from("tutor_accounts")
                    .select("owner_profile_id")
                    .eq("id", tutorAccountId)
                    .single();
                if (!tutorAccount?.owner_profile_id) return;
                const ownerId = tutorAccount.owner_profile_id;

                const [{ data: tutorUser, error: tutorLookupError }, { data: tutorProfile }] = await Promise.all([
                    adminClient.auth.admin.getUserById(ownerId),
                    adminClient.from("profiles").select("timezone").eq("id", ownerId).single(),
                ]);

                const formattedTime = formatInTimezone(newStartsAt, tutorProfile?.timezone || "UTC", {
                    weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                });

                if (tutorLookupError) {
                    console.error("Failed to look up tutor email for reschedule notice:", tutorLookupError.message);
                } else if (tutorUser?.user?.email) {
                    await sendEmail({
                        to: tutorUser.user.email,
                        subject: `${studentName} moved a lesson`,
                        html: `
              <p>${studentName} rescheduled a lesson to:</p>
              <p><strong>${formattedTime}</strong></p>
              <p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/calendar">View your calendar →</a></p>
            `,
                    });
                }

                await createNotification(adminClient, ownerId, "lesson_rescheduled", `${studentName} moved a lesson to ${formattedTime}`, "/dashboard/calendar");
            })();

            await Promise.allSettled([googleTask, notifyTask, extendDailyRoom(lessonId, newEndsAt)]);
            console.log("Student reschedule side effects finished for lesson", lessonId);
        } catch (err) {
            console.error("Student reschedule side effects failed for lesson", lessonId, err);
        }
    });

    revalidatePath("/portal/calendar");
    revalidatePath("/portal");
    return { success: true, message: "Lesson rescheduled." };
}