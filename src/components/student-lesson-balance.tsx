type StudentLessonBalanceProps = {
    lessonCreditBalance: number;
    scheduledLessonCount: number;
    completedLessonCount: number;
    lessonPriceCents: number;
    lessonDurationMinutes: number;
    currency: string;
};

export function StudentLessonBalance({
    lessonCreditBalance,
    scheduledLessonCount,
    completedLessonCount,
    lessonPriceCents,
    lessonDurationMinutes,
    currency,
}: StudentLessonBalanceProps) {
    const formattedPrice = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
    }).format(lessonPriceCents / 100);

    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">
                My lesson credits
            </h2>

            <p className="mt-1 text-sm text-slate-500">
                Track your prepaid lessons and available credits.
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-medium text-slate-500">
                        Available to book
                    </p>

                    <p className="mt-2 text-3xl font-semibold">
                        {lessonCreditBalance}
                    </p>
                </div>

                <div className="rounded-xl bg-primary-light p-3">
                    <p className="text-xs font-medium text-primary">
                        Scheduled
                    </p>

                    <p className="mt-2 text-3xl font-semibold text-primary">
                        {scheduledLessonCount}
                    </p>
                </div>

                <div className="rounded-xl bg-emerald-50 p-3">
                    <p className="text-xs font-medium text-emerald-700">
                        Completed
                    </p>

                    <p className="mt-2 text-3xl font-semibold text-emerald-700">
                        {completedLessonCount}
                    </p>
                </div>
            </div>

            <p className="mt-3 text-sm text-slate-500">
                {lessonCreditBalance > 0
                    ? `You have ${lessonCreditBalance} ${
                        lessonCreditBalance === 1
                            ? "credit"
                            : "credits"
                    } available to book additional lessons.`
                    : scheduledLessonCount > 0
                        ? "You have prepaid lessons scheduled, but no credits available for additional bookings."
                        : "You have no credits available to book additional lessons."}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                <div>
                    <p className="text-sm text-slate-500">
                        Price per lesson
                    </p>

                    <p className="mt-1 font-semibold">
                        {formattedPrice}
                    </p>
                </div>

                <div>
                    <p className="text-sm text-slate-500">
                        Lesson duration
                    </p>

                    <p className="mt-1 font-semibold">
                        {lessonDurationMinutes} minutes
                    </p>
                </div>
            </div>
        </div>
    );
}