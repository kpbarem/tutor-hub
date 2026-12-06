type StudentLessonBalanceProps = {
    lessonCreditBalance: number;
    lessonPriceCents: number;
    lessonDurationMinutes: number;
    currency: string;
};

export function StudentLessonBalance({
    lessonCreditBalance,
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
                View your available prepaid lessons.
            </p>

            <div className="mt-4 rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">
                    Available lessons
                </p>

                <p className="mt-1 text-3xl font-semibold">
                    {lessonCreditBalance}
                </p>

                <p className="mt-1 text-sm text-slate-500">
                    {lessonCreditBalance > 0
                        ? `${lessonCreditBalance} ${
                            lessonCreditBalance === 1
                                ? "lesson"
                                : "lessons"
                        } remaining`
                        : "You have no available lesson credits."}
                </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4">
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