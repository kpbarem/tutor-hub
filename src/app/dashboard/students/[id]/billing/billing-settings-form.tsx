"use client";

import { useActionState } from "react";
import { saveBillingSettings } from "./actions";
import { SubmitButton } from "@/components/submit-button";

type BillingSettingsFormProps = {
    studentId: string;
    lessonPriceCents: number | null;
    currency: string;
};

const initialState = {
    success: false,
    message: "",
};

export function BillingSettingsForm({
    studentId,
    lessonPriceCents,
    currency,
}: BillingSettingsFormProps) {
    const [state, formAction] = useActionState(
        saveBillingSettings.bind(null, studentId),
        initialState
    );

    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">
                Lesson pricing & billing
            </h2>

            <p className="mt-1 text-sm text-slate-500">
                Configure the individual lesson price for this student.
            </p>

            <form action={formAction} className="mt-5 space-y-4">
                <div>
                    <label
                        htmlFor="lessonPrice"
                        className="block text-sm font-medium text-slate-700"
                    >
                        Price per lesson ({currency.toUpperCase()})
                    </label>

                    <input
                        id="lessonPrice"
                        name="lessonPrice"
                        type="number"
                        min="0.01"
                        max="21474836.47"
                        step="0.01"
                        required
                        defaultValue={
                            lessonPriceCents !== null
                                ? (lessonPriceCents / 100).toFixed(2)
                                : ""
                        }
                        placeholder="25.00"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                </div>

                <div>
                    <p className="text-sm font-medium text-slate-700">
                        Lesson duration
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                        60 minutes
                    </p>
                </div>

                <SubmitButton
                    pendingLabel="Saving..."
                    className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover"
                >
                    Save billing settings
                </SubmitButton>

                {state.message && (
                    <p
                        role="status"
                        className={`text-sm font-medium ${
                            state.success
                                ? "text-emerald-600"
                                : "text-red-600"
                        }`}
                    >
                        {state.message}
                    </p>
                )}
            </form>
        </div>
    );
}