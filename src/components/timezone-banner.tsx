"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";


function normalize(timezone: string): string | null {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: timezone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

function clockIn(timezone: string): string | null {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" }).format(new Date());
  } catch {
    return null;
  }
}

function pretty(timezone: string) {
  return timezone.replace(/_/g, " ");
}

export function TimezoneBanner({
  scope,
  savedTimezone,
  action,
}: {
  scope: "tutor" | "student";
  savedTimezone: string;
  action: (timezone: string) => Promise<void>;
}) {
  const router = useRouter();
  const storageKey = `tz-banner-dismissed:${scope}`;
  const [browserTimezone, setBrowserTimezone] = useState<string | null>(null);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);


  useEffect(() => {
    setBrowserTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    try {
      setDismissedFor(localStorage.getItem(storageKey));
    } catch {
      
    }
  }, [storageKey]);

  if (!browserTimezone || dismissedFor === browserTimezone) return null;
  if (normalize(browserTimezone) === normalize(savedTimezone)) return null;

  const detected = browserTimezone;
  const deviceClock = clockIn(detected);
  const savedClock = clockIn(savedTimezone);

  const handleSwitch = async () => {
    setSaving(true);
    setError(null);
    try {
      await action(detected);
      console.log("Timezone switched to", detected);
      router.refresh();
    } catch (err) {
      console.error("Failed to switch timezone:", err);
      setError("Couldn't switch your timezone. Please try again from Settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleKeep = () => {
    try {
      localStorage.setItem(storageKey, detected);
    } catch {
      // Not remembered across reloads, but it still hides for this session.
    }
    setDismissedFor(detected);
  };

  return (
    <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Globe size={18} className="mt-0.5 shrink-0" />
          <p>
            Your device is on <strong>{pretty(detected)}</strong>
            {deviceClock && ` (${deviceClock})`}, but Tutor Hub is showing times in <strong>{pretty(savedTimezone)}</strong>
            {savedClock && ` (${savedClock})`}.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <button
            onClick={handleSwitch}
            disabled={saving}
            className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? "Switching…" : `Switch to ${pretty(detected)}`}
          </button>
          <button onClick={handleKeep} disabled={saving} className="text-xs font-semibold text-amber-800 underline">
            Keep {pretty(savedTimezone)}
          </button>
        </div>
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}