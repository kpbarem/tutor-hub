import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getTutorAccountId } from "@/lib/get-tutor-account";
import { getTutorTimezone } from "@/lib/get-tutor-timezone";
import { CalendarGrid, type CalendarLesson } from "@/components/calendar-grid";
import { getWeekDays, getWeekBoundsUtc, safeTimezone, formatDateKey } from "@/lib/calendar-week";
import { rescheduleLesson } from "./actions";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string }>;
}) {
  const { offset: offsetParam } = await searchParams;
  const offset = Number(offsetParam ?? "0") || 0;

  const supabase = await createClient();
  const [tutorAccountId, rawTimezone] = await Promise.all([getTutorAccountId(supabase), getTutorTimezone(supabase)]);
  const timezone = safeTimezone(rawTimezone);

  const days = getWeekDays(offset, timezone);
  const { start, end } = getWeekBoundsUtc(days, timezone);

  const [{ data: lessonRows }, { data: blocks }] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, starts_at, ends_at, topic, video_room_url, students(name)")
      .eq("tutor_account_id", tutorAccountId)
      .neq("status", "cancelled")
      .gte("starts_at", start.toISOString())
      .lt("starts_at", end.toISOString())
      .order("starts_at"),
    supabase
      .from("availability_blocks")
      .select("id, starts_at, ends_at, note")
      .eq("tutor_account_id", tutorAccountId)
      .lt("starts_at", end.toISOString())
      .gt("ends_at", start.toISOString()),
  ]);

  const lessons: CalendarLesson[] = (lessonRows ?? []).map((lesson) => ({
    id: lesson.id,
    starts_at: lesson.starts_at,
    ends_at: lesson.ends_at,
    topic: lesson.topic,
    video_room_url: lesson.video_room_url,
    label: (lesson.students as unknown as { name: string } | null)?.name ?? "Unknown student",
  }));

  const rangeOptions = { month: "short", day: "numeric" } as const;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold">Calendar</h1>
          <p className="mt-2 text-slate-500">Drag a lesson to reschedule it.</p>
        </div>
        <Link
          href="/dashboard/calendar/new"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover"
        >
          <CalendarPlus size={18} /> Schedule lesson
        </Link>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Link href={`/dashboard/calendar?offset=${offset - 1}`} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 hover:bg-slate-50">
            <ChevronLeft size={18} />
          </Link>
          <Link href={`/dashboard/calendar?offset=${offset + 1}`} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 hover:bg-slate-50">
            <ChevronRight size={18} />
          </Link>
          {offset !== 0 && (
            <Link href="/dashboard/calendar" className="ml-1 text-sm font-semibold text-primary">
              Today
            </Link>
          )}
        </div>
        <p className="text-sm font-semibold text-slate-600">
          {formatDateKey(days[0].key, rangeOptions)} – {formatDateKey(days[6].key, rangeOptions)}
        </p>
      </div>

      <CalendarGrid
        days={days}
        lessons={lessons}
        blocks={blocks ?? []}
        timezone={timezone}
        callPathPrefix="/dashboard/lessons"
        onReschedule={rescheduleLesson}
      />
    </div>
  );
}