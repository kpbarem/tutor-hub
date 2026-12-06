"use client";

import { useRef, useState } from "react";
// import { cancelLessonAsStudent } from "@/app/portal/(protected)/actions";

export function CancelLessonButton({
  lessonId,
  cancelAction,
  restoresLessonCredit = false,
}: {
  lessonId: string;
  cancelAction: (lessonId: string) => Promise<{
    success: boolean;
    message: string;
  }>;
  restoresLessonCredit?: boolean;
}) {
  const [step, setStep] = useState<"idle" | "confirm" | "cancelling" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function handleConfirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setStep("cancelling");

    try {
      const result = await cancelAction(lessonId);
      if (!result.success) {
        setError(result.message);
        setStep("confirm");
        inFlight.current = false;
        return;
      }
      setStep("done");
    } catch (err) {
      console.error("Cancelling lesson failed:", err);
      setError("Something went wrong — please try again.");
      setStep("confirm");
      inFlight.current = false;
    }
  }

  if (step === "done") {
    return <span className="text-xs font-semibold text-emerald-600">Cancelled ✓</span>;
  }

  if (step === "idle") {
    return (
      <button onClick={() => setStep("confirm")} className="text-xs font-semibold text-red-600 hover:text-red-700">
        Cancel
      </button>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <p className="text-xs text-slate-500">
        {restoresLessonCredit
          ? "Cancel this lesson? One lesson credit will be returned."
          : "Cancel this lesson?"}
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={handleConfirm}
          disabled={step === "cancelling"}
          className="text-xs font-semibold text-red-600 hover:text-red-700 disabled:opacity-50"
        >
          {step === "cancelling" ? "Cancelling…" : "Yes, cancel"}
        </button>
        <button
          onClick={() => setStep("idle")}
          disabled={step === "cancelling"}
          className="text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:opacity-50"
        >
          Keep
        </button>
      </div>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}