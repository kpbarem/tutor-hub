import Link from "next/link";
import { CalendarDays, MessageCircle, WalletCards, BookOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getStudentRecord } from "@/lib/get-student-record";
import { formatInTimezone } from "@/lib/format-in-timezone";
import { CancelLessonButton } from "@/components/cancel-lesson-button";
import { cancelLessonAsStudent } from "./actions";
import { StudentLessonBalance } from "@/components/student-lesson-balance";
import { LessonPurchaseForm } from "@/components/lesson-purchase-form";


export default async function PortalPage() {
    const supabase = await createClient();
    const student = await getStudentRecord(supabase);
    if (!student) return null; // layout already guards this; satisfies TypeScript

    const { data: billingSettings, error: billingError } =
        await supabase
            .from("student_billing_settings")
            .select(`
            prepaid_enabled,
            lesson_price_cents,
            lesson_duration_minutes
        `)
            .eq("student_id", student.id)
            .maybeSingle();

    if (billingError) {
        console.error(
            "Loading student billing settings failed:",
            billingError.message
        );
    }

    let lessonCreditBalance: number | null = null;
    let scheduledLessonCount: number | null = null;
    let completedLessonCount: number | null = null;
    let stripePaymentsAvailable = false;

    if (!billingError && billingSettings?.prepaid_enabled) {
        const { data: creditBalance, error: creditError } =
            await supabase.rpc("get_lesson_credit_balance", {
                p_student_id: student.id,
            });

        if (creditError) {
            console.error(
                "Loading student lesson credits failed:",
                creditError.message
            );
        } else {
            lessonCreditBalance = creditBalance;
        }
    }

    if (!billingError && billingSettings?.prepaid_enabled) {
        const [
            scheduledResult,
            completedResult,
            tutorAccountResult,
        ] = await Promise.all([
            supabase
                .from("lesson_credit_transactions")
                .select("id, lessons!inner(status)", {
                    count: "exact",
                    head: true,
                })
                .eq("student_id", student.id)
                .eq("transaction_type", "booking")
                .eq("lessons.status", "confirmed"),

            supabase
                .from("lesson_credit_transactions")
                .select("id, lessons!inner(status)", {
                    count: "exact",
                    head: true,
                })
                .eq("student_id", student.id)
                .eq("transaction_type", "booking")
                .eq("lessons.status", "completed"),

            supabase
                .from("tutor_accounts")
                .select("stripe_connect_account_id, stripe_payouts_enabled")
                .eq("id", student.tutor_account_id)
                .single(),
        ]);

        if (scheduledResult.error) {
            console.error(
                "Loading scheduled prepaid lessons failed:",
                scheduledResult.error.message
            );
        } else {
            scheduledLessonCount = scheduledResult.count;
        }

        if (completedResult.error) {
            console.error(
                "Loading completed prepaid lessons failed:",
                completedResult.error.message
            );
        } else {
            completedLessonCount = completedResult.count;
        }

        if (tutorAccountResult.error) {
            console.error(
                "Loading tutor payment settings failed:",
                tutorAccountResult.error.message
            );
        } else {
            stripePaymentsAvailable = Boolean(
                tutorAccountResult.data?.stripe_connect_account_id &&
                tutorAccountResult.data?.stripe_payouts_enabled
            );
        }
    }



    const { data: upcomingLessons } = await supabase
        .from("lessons")
        .select("id, starts_at, ends_at, topic, video_room_url, status")
        .eq("student_id", student.id)
        .neq("status", "cancelled")
        .gte("ends_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(5);

    const prepaidLessonIds = new Set<string>();

    if (upcomingLessons && upcomingLessons.length > 0) {
        const { data: bookingCredits, error: bookingCreditError } =
            await supabase
                .from("lesson_credit_transactions")
                .select("lesson_id")
                .eq("student_id", student.id)
                .eq("transaction_type", "booking")
                .in(
                    "lesson_id",
                    upcomingLessons.map((lesson) => lesson.id)
                );

        if (bookingCreditError) {
            console.error(
                "Loading lesson booking credits failed:",
                bookingCreditError.message
            );
        } else {
            for (const credit of bookingCredits ?? []) {
                if (credit.lesson_id) {
                    prepaidLessonIds.add(credit.lesson_id);
                }
            }
        }
    }

    const { data: payments } = await supabase
        .from("payments")
        .select("amount_cents, status")
        .eq("student_id", student.id);

    const outstandingCents = (payments ?? [])
        .filter((p) => p.status === "pending")
        .reduce((sum, p) => sum + p.amount_cents, 0);

    return (
        <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-light text-primary"><CalendarDays size={18} /></span>
                        <p className="font-semibold">Next lesson</p>
                    </div>
                    <p className="mt-3 text-sm text-slate-600">
                        {upcomingLessons && upcomingLessons.length > 0
                            ? formatInTimezone(new Date(upcomingLessons[0].starts_at), student.timezone, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
                            : "No lessons scheduled yet"}
                    </p>
                    {upcomingLessons && upcomingLessons.length > 0 && upcomingLessons[0].video_room_url && (
                        <Link
                            href={`/portal/lessons/${upcomingLessons[0].id}/call`}
                            className="mt-3 inline-block text-sm font-semibold text-primary hover:text-primary-hover"
                        >
                            Join call →
                        </Link>
                    )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600"><WalletCards size={18} /></span>
                        <p className="font-semibold">Balance due</p>
                    </div>
                    <p className="mt-3 text-2xl font-bold">${(outstandingCents / 100).toFixed(2)}</p>
                    <Link href="/portal/payments" className="mt-2 inline-block text-sm font-semibold text-primary hover:text-primary-hover">
                        Make a payment →
                    </Link>
                </div>
            </div>
            {!billingError && billingSettings?.prepaid_enabled && (
                lessonCreditBalance !== null &&
                    scheduledLessonCount !== null &&
                    completedLessonCount !== null &&
                    billingSettings.lesson_price_cents !== null ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <StudentLessonBalance
                            lessonCreditBalance={lessonCreditBalance}
                            scheduledLessonCount={scheduledLessonCount}
                            completedLessonCount={completedLessonCount}
                            lessonPriceCents={billingSettings.lesson_price_cents}
                            lessonDurationMinutes={billingSettings.lesson_duration_minutes}
                            currency="USD"
                        />

                        {stripePaymentsAvailable ? (
                            <LessonPurchaseForm
                                lessonPriceCents={billingSettings.lesson_price_cents}
                                lessonDurationMinutes={billingSettings.lesson_duration_minutes}
                                currency="USD"
                            />
                        ) : (
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                <h2 className="font-semibold">
                                    Need more lesson credits?
                                </h2>

                                <p className="mt-2 text-sm text-slate-500">
                                    Contact your tutor to arrange payment
                                    and add more lesson credits to your account.
                                </p>

                                <Link
                                    href="/portal/messages"
                                    className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover"
                                >
                                    <MessageCircle size={18} />
                                    Message your tutor
                                </Link>
                            </div>
                        )}
                    </div>
                ) : (
                    <p className="text-sm text-red-600">
                        Lesson credits are temporarily unavailable.
                    </p>
                )
            )}

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-5">
                    <h2 className="font-semibold">Upcoming lessons</h2>
                </div>
                <div className="divide-y divide-slate-100">
                    {!upcomingLessons || upcomingLessons.length === 0 ? (
                        <p className="p-6 text-center text-sm text-slate-500">No upcoming lessons.</p>
                    ) : (
                        upcomingLessons.map((lesson) => (
                            <div key={lesson.id} className="flex items-center justify-between p-5">
                                <div>
                                    <p className="font-semibold">
                                        {new Date(lesson.starts_at) <= new Date() ? (
                                            <span className="text-emerald-600">● Live now</span>
                                        ) : (
                                            formatInTimezone(new Date(lesson.starts_at), student.timezone, { weekday: "short", month: "short", day: "numeric" })
                                        )}
                                    </p>
                                    {lesson.topic && <p className="text-sm text-slate-500">{lesson.topic}</p>}
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                    <p className="text-sm text-slate-500">
                                        {formatInTimezone(new Date(lesson.starts_at), student.timezone, { hour: "numeric", minute: "2-digit" })}
                                    </p>
                                    {lesson.video_room_url && (
                                        <Link href={`/portal/lessons/${lesson.id}/call`} className="text-xs font-semibold text-primary hover:text-primary-hover">
                                            Join call →
                                        </Link>
                                    )}
                                    <CancelLessonButton
                                        lessonId={lesson.id}
                                        cancelAction={cancelLessonAsStudent}
                                        restoresLessonCredit={
                                            lesson.status === "confirmed" &&
                                            prepaidLessonIds.has(lesson.id)
                                        }
                                    />
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            <Link
                href="/portal/messages"
                className="flex items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-4 text-sm font-semibold text-white hover:bg-primary-hover"
            >
                <MessageCircle size={18} /> Message your tutor
            </Link>
            <Link
                href="/portal/schedule"
                className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
                Schedule a lesson
            </Link>
            <Link
                href="/portal/calendar"
                className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
                View calendar
            </Link>
            <Link
                href="/portal/homework"
                className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
                <BookOpen size={18} /> View homework
            </Link>
            <Link
                href="/portal/settings"
                className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
                Settings
            </Link>
        </div>
    );
}