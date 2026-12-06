type CreditTransaction = {
    id: string;
    quantity: number;
    transaction_type: string;
    description: string | null;
    created_at: string;
};

type CreditTransactionHistoryProps = {
    transactions: CreditTransaction[];
};

const transactionLabels: Record<string, string> = {
    purchase: "Lesson purchase",
    booking: "Lesson booking",
    cancellation: "Lesson cancellation",
    adjustment: "Manual adjustment",
    payment_reversal: "Payment reversal",
};

export function CreditTransactionHistory({
    transactions,
}: CreditTransactionHistoryProps) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">
                Lesson credit history
            </h2>

            <p className="mt-1 text-sm text-slate-500">
                Recent changes to this student's lesson credits.
            </p>

            {transactions.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">
                    No lesson credit transactions yet.
                </p>
            ) : (
                <div className="mt-4 divide-y divide-slate-100">
                    {transactions.map((transaction) => (
                        <div
                            key={transaction.id}
                            className="flex items-start justify-between gap-4 py-3"
                        >
                            <div className="min-w-0">
                                <p className="text-sm font-medium">
                                    {transactionLabels[
                                        transaction.transaction_type
                                    ] ?? transaction.transaction_type}
                                </p>

                                {transaction.description && (
                                    <p className="mt-1 break-words text-sm text-slate-500">
                                        {transaction.description}
                                    </p>
                                )}

                                <p className="mt-1 text-xs text-slate-400">
                                    {new Date(
                                        transaction.created_at
                                    ).toLocaleDateString("en-US", {
                                        year: "numeric",
                                        month: "short",
                                        day: "numeric",
                                        timeZone: "UTC",
                                    })}{" "}
                                    (UTC)
                                </p>
                            </div>

                            <p
                                className={`shrink-0 text-sm font-semibold ${
                                    transaction.quantity > 0
                                        ? "text-emerald-600"
                                        : "text-red-600"
                                }`}
                            >
                                {transaction.quantity > 0 ? "+" : ""}
                                {transaction.quantity}
                            </p>
                        </div>
                    ))}
                </div>
            )}

            {transactions.length === 20 && (
                <p className="mt-3 text-xs text-slate-400">
                    Showing the latest 20 transactions.
                </p>
            )}
        </div>
    );
}