"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { purchaseLessonCredits } from "@/app/portal/(protected)/payments/actions";

type LessonPurchaseFormProps = {
    lessonPriceCents: number;
    lessonDurationMinutes: number;
    currency: string;
};

export function LessonPurchaseForm({
    lessonPriceCents,
    lessonDurationMinutes,
    currency,
}: LessonPurchaseFormProps) {
    const [quantity, setQuantity] = useState("1");

    const lessonQuantity = Number(quantity);

    const isValidQuantity =
        /^\d+$/.test(quantity) &&
        Number.isSafeInteger(lessonQuantity) &&
        lessonQuantity >= 1 &&
        lessonQuantity <= 100;

    const totalCents = isValidQuantity
        ? lessonPriceCents * lessonQuantity
        : 0;

    const isValidPurchase =
        isValidQuantity &&
        totalCents >= 50 &&
        totalCents <= 99999999;

    const formatCurrency = (cents: number) =>
        new Intl.NumberFormat("en-US", {
            style: "currency",
            currency,
        }).format(cents / 100);

    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">
                Purchase lessons
            </h2>

            <p className="mt-1 text-sm text-slate-500">
                Purchase lesson credits in advance and use them
                to book lessons with your tutor.
            </p>

            <form action={purchaseLessonCredits} className="mt-5 space-y-5">
                <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-600">
                        Price per {lessonDurationMinutes}-minute lesson
                    </span>

                    <span className="font-semibold text-slate-900">
                        {formatCurrency(lessonPriceCents)}
                    </span>
                </div>

                <div>
                    <label
                        htmlFor="lessonQuantity"
                        className="block text-sm font-medium text-slate-700"
                    >
                        Number of lessons
                    </label>

                    <input
                        id="lessonQuantity"
                        name="quantity"
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        required
                        value={quantity}
                        onChange={(event) =>
                            setQuantity(event.target.value)
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                    />

                    <div className="mt-3 grid grid-cols-4 gap-2">
                        {[1, 5, 10, 20].map((count) => (
                            <button
                                key={count}
                                type="button"
                                onClick={() =>
                                    setQuantity(String(count))
                                }
                                className={`rounded-xl border px-2 py-2 text-sm font-medium transition-colors ${
                                    lessonQuantity === count
                                        ? "border-slate-900 bg-slate-900 text-white"
                                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                }`}
                            >
                                {count}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                    <div>
                        <p className="text-sm text-slate-500">
                            Total purchase amount
                        </p>

                        <p className="text-2xl font-bold text-slate-900">
                            {formatCurrency(totalCents)}
                        </p>
                    </div>

                    <span className="text-sm text-slate-500">
                        {currency.toUpperCase()}
                    </span>
                </div>

                {!isValidPurchase && (
                    <p className="text-sm text-red-600">
                        Please enter a valid lesson quantity
                        and purchase amount.
                    </p>
                )}

                <fieldset disabled={!isValidPurchase}>
                    <SubmitButton
                        pendingLabel="Preparing checkout..."
                        className="w-full rounded-xl bg-slate-900 px-4 py-3 font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        Proceed to checkout
                    </SubmitButton>
                </fieldset>

                <p className="text-center text-xs text-slate-500">
                    Secure payment powered by Stripe
                </p>
            </form>
        </div>
    );
}