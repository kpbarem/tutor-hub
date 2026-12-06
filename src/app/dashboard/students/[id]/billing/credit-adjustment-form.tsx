"use client";

import { useActionState } from "react";
import { adjustLessonCredits } from "./actions";
import { SubmitButton } from "@/components/submit-button";

type CreditAdjustmentFormProps = {
    studentId: string;
    lessonCreditBalance: number;
};

const initialState = {
    success: false,
    message: "",
};

export function CreditAdjustmentForm({
    studentId,
    lessonCreditBalance,
}: CreditAdjustmentFormProps) {
    const [state, formAction] = useActionState(
        adjustLessonCredits.bind(null, studentId),
        initialState
    );

    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">
                Lesson credits
            </h2>

            <p className="mt-1 text-sm text-slate-500">
                Manage this student's prepaid lesson balance.
            </p>

            <div className="mt-4 rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">
                    Available lesson credits
                </p>

                <p className="mt-1 text-3xl font-semibold">
                    {lessonCreditBalance}
                </p>
            </div>

            <form action={formAction} className="mt-5 space-y-4">
                <div>
                    <label
                        htmlFor="operation"
                        className="block text-sm font-medium text-slate-700"
                    >
                        Adjustment type
                    </label>

                    <select
                        id="operation"
                        name="operation"
                        defaultValue="add"
                        required
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                        <option value="add">
                            Add credits
                        </option>

                        <option value="remove">
                            Remove credits
                        </option>
                    </select>
                </div>

                <div>
                    <label
                        htmlFor="quantity"
                        className="block text-sm font-medium text-slate-700"
                    >
                        Number of lessons
                    </label>

                    <input
                        id="quantity"
                        name="quantity"
                        type="number"
                        min="1"
                        max="1000"
                        step="1"
                        required
                        placeholder="5"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                </div>

                <div>
                    <label
                        htmlFor="description"
                        className="block text-sm font-medium text-slate-700"
                    >
                        Reason for adjustment
                    </label>

                    <textarea
                        id="description"
                        name="description"
                        rows={3}
                        maxLength={500}
                        required
                        placeholder="e.g. Payment received outside TutorHub"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                </div>

                <SubmitButton
                    pendingLabel="Applying..."
                    className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover"
                >
                    Apply adjustment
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