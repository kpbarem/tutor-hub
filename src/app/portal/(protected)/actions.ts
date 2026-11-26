"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentRecord } from "@/lib/get-student-record";
import { removeLessonFromGoogle } from "@/lib/google-calendar";
import { sendEmail } from "@/lib/email";
import { createNotification } from "@/lib/create-notification";
import { formatInTimezone } from "@/lib/format-in-timezone";

export async function cancelLessonAsStudent(lessonId: string) {
  const supabase = await createClient();
  const student = await getStudentRecord(supabase);
  if (!student) return { success: false, message: "Not logged in as a student." };

  // Only cancels a lesson that is still active. A second click, a retry, or two requests
  // arriving at the same instant match zero rows here (the database lets only one UPDATE
  // through), so no duplicate emails or notifications can be sent.
  const { data: cancelledLesson, error } = await supabase
    .from("lessons")
    .update({ status: "cancelled" })
    .eq("id", lessonId)
    .eq("student_id", student.id)
    .neq("status", "cancelled")
    .select("google_event_id, tutor_account_id, starts_at")
    .maybeSingle();

  if (error) {
    console.error("Failed to cancel lesson:", error.message);
    return { success: false, message: "Could not cancel the lesson — please try again." };
  }

  if (!cancelledLesson) {
    return {
      success: false,
      message: "Could not cancel the lesson. It may already be cancelled.",
    };
  }

  console.log("Lesson cancelled by student:", lessonId);

  const tutorAccountId = cancelledLesson.tutor_account_id as string;
  const googleEventId = cancelledLesson.google_event_id as string | null;
  const startsAt = new Date(cancelledLesson.starts_at);
  const studentName = student.name;

  // Slow side effects run after the response is sent.
  after(async () => {
    const adminClient = createAdminClient();
    try {
      const googleTask = googleEventId
        ? removeLessonFromGoogle(adminClient, tutorAccountId, googleEventId)
        : Promise.resolve();

      const notifyTask = (async () => {
        const { data: tutorAccount } = await adminClient
          .from("tutor_accounts")
          .select("owner_profile_id")
          .eq("id", tutorAccountId)
          .single();
        if (!tutorAccount?.owner_profile_id) return;
        const ownerId = tutorAccount.owner_profile_id;

        // Admin client on purpose: a student's own client can't read the tutor's profile.
        const [{ data: tutorUser, error: tutorLookupError }, { data: tutorProfile }] = await Promise.all([
          adminClient.auth.admin.getUserById(ownerId),
          adminClient.from("profiles").select("timezone").eq("id", ownerId).single(),
        ]);

        const formattedTime = formatInTimezone(startsAt, tutorProfile?.timezone || "UTC", {
          weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        });

        const tasks: Promise<unknown>[] = [
          createNotification(adminClient, ownerId, "lesson_cancelled", `${studentName} cancelled the lesson on ${formattedTime}`, "/dashboard/calendar"),
        ];

        if (tutorLookupError) {
          console.error("Failed to look up tutor email for cancellation notice:", tutorLookupError.message);
        } else if (tutorUser?.user?.email) {
          tasks.push(
            sendEmail({
              to: tutorUser.user.email,
              subject: `${studentName} cancelled a lesson`,
              html: `
                <p>${studentName} cancelled their lesson scheduled for:</p>
                <p><strong>${formattedTime}</strong></p>
                <p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/calendar">View your calendar →</a></p>
              `,
            })
          );
        }

        await Promise.allSettled(tasks);
      })();

      await Promise.allSettled([googleTask, notifyTask]);
      console.log("Cancel side effects finished for lesson", lessonId);
    } catch (err) {
      console.error("Cancel side effects failed for lesson", lessonId, err);
    }
  });

  revalidatePath("/portal");
  revalidatePath("/portal/calendar");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/calendar");
  revalidatePath(`/dashboard/students/${student.id}`);
  return { success: true, message: "Lesson cancelled." };
}