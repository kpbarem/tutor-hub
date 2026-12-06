"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStudentRecord } from "@/lib/get-student-record";
import { checkScheduleConflict } from "@/lib/check-schedule-conflict";
import { pushLessonToGoogle } from "@/lib/google-calendar";
import { sendEmail } from "@/lib/email";
import { formatInTimezone } from "@/lib/format-in-timezone";
import { createAdminClient } from "@/lib/supabase/admin";
import { createNotification } from "@/lib/create-notification";
import { getLessonBookingError } from "@/lib/lesson-booking-error";

export async function createLessonAsStudent(startsAtIso: string, duration: number, topic: string) {
    const supabase = await createClient();
    const student = await getStudentRecord(supabase);
    if (!student) redirect("/portal/login");
    // const startsAtIso = formData.get("startsAtIso") as string;
    // const duration = Number(formData.get("duration"));
    // const topic = formData.get("topic") as string;

    const startsAt = new Date(startsAtIso);
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    const conflict = await checkScheduleConflict(createAdminClient(), student.tutor_account_id, startsAt, endsAt);
    if (conflict) {
        throw new Error(conflict);
    }

    const { data: lesson, error } = await supabase
        .from("lessons")
        .insert({
            tutor_account_id: student.tutor_account_id,
            student_id: student.id,
            starts_at: startsAt.toISOString(),
            ends_at: endsAt.toISOString(),
            topic: topic || null,
        })
        .select("id")
        .single();

    if (error) {
        throw new Error(getLessonBookingError(error.message));
    }

    let videoRoomUrl: string | null = null;
    try {
        console.log("Attempting Daily room creation. Key present:", !!process.env.DAILY_API_KEY);
        const roomResponse = await fetch("https://api.daily.co/v1/rooms", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${process.env.DAILY_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                name: `lesson-${lesson.id}`,
                properties: {
                    exp: Math.floor(endsAt.getTime() / 1000) + 60 * 60,
                    enable_chat: true,
                },
            }),
        });

        console.log("Daily response status:", roomResponse.status);

        if (roomResponse.ok) {
            const room = await roomResponse.json();
            videoRoomUrl = room.url;
            console.log("Daily room created:", room.url);
            const { error: updateError } = await supabase
                .from("lessons")
                .update({ video_room_url: room.url })
                .eq("id", lesson.id);

            if (updateError) {
                console.error("Failed to save video_room_url:", updateError.message);
            } else {
                console.log("Successfully saved video_room_url to lesson", lesson.id);
            }
        } else {
            console.error("Daily room creation failed:", await roomResponse.text());
        }
    } catch (err) {
        console.error("Daily room creation threw:", err);
    }

    if (student.email) {
        const formattedTime = formatInTimezone(startsAt, student.timezone, {
            weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        });

        await sendEmail({
            to: student.email,
            subject: `Lesson scheduled: ${formattedTime}`,
            html: `
                <p>Hi ${student.name},</p>
                <p>You scheduled a lesson:</p>
                <p><strong>${formattedTime}</strong></p>
                ${topic ? `<p>Topic: ${topic}</p>` : ""}
                ${videoRoomUrl ? `<p><a href="${videoRoomUrl}">Join the call →</a></p>` : ""}
                <p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/portal">View in your student portal →</a></p>
            `,
        });
    }

    const { data: tutorAccount } = await supabase
        .from("tutor_accounts")
        .select("owner_profile_id")
        .eq("id", student.tutor_account_id)
        .single();

    if (tutorAccount?.owner_profile_id) {
        const adminClient = createAdminClient();
        const { data: tutorUser, error: tutorLookupError } = await adminClient.auth.admin.getUserById(tutorAccount.owner_profile_id);

        if (tutorLookupError) {
            console.error("Failed to look up tutor email for booking notification:", tutorLookupError.message);
        } else if (tutorUser?.user?.email) {
            const { data: tutorProfile } = await adminClient
                .from("profiles")
                .select("timezone")
                .eq("id", tutorAccount.owner_profile_id)
                .single();

            const formattedTimeForTutor = formatInTimezone(startsAt, tutorProfile?.timezone || "UTC", {
                weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
            });

            await sendEmail({
                to: tutorUser.user.email,
                subject: `${student.name} booked a lesson`,
                html: `
                    <p>${student.name} scheduled a new lesson:</p>
                    <p><strong>${formattedTimeForTutor}</strong></p>
                    ${topic ? `<p>Topic: ${topic}</p>` : ""}
                    <p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/calendar">View in your calendar →</a></p>
                `,
            });
        }
        if (tutorAccount?.owner_profile_id) {
            await createNotification(
                supabase,
                tutorAccount.owner_profile_id,
                "lesson_scheduled",
                `${student.name} booked a lesson`,
                "/dashboard/calendar"
            );
        }
    }

    await pushLessonToGoogle(
        supabase,
        student.tutor_account_id,
        lesson.id,
        `Lesson with ${student.name}`,
        topic || "",
        startsAt,
        endsAt
    );

    revalidatePath("/portal");
    // redirect("/portal");
}