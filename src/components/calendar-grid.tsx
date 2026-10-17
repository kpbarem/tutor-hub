"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatInTimezone } from "@/lib/format-in-timezone";
import { GRID_HOURS, GRID_START_HOUR, GRID_TOTAL_HEIGHT, PX_PER_HOUR, getTopOffsetPx, getHeightPx } from "@/lib/calendar-grid";
import { getDateKey, zonedTimeToDate, type WeekDay } from "@/lib/calendar-week";

export type CalendarLesson = {
  id: string;
  starts_at: string;
  ends_at: string;
  label: string;
  topic: string | null;
  video_room_url: string | null;
};
export type CalendarBlock = { id: string; starts_at: string; ends_at: string; note: string | null };
type RescheduleResult = { success: boolean; message: string };

const GRID_COLUMNS = "64px repeat(7, 1fr)";
const SNAP_MINUTES = 15;
const MINUTES_PER_DAY = 24 * 60;

export function CalendarGrid({
  days,
  lessons: initialLessons,
  blocks,
  timezone,
  callPathPrefix,
  onReschedule,
}: {
  days: WeekDay[];
  lessons: CalendarLesson[];
  blocks: CalendarBlock[];
  timezone: string;
  callPathPrefix: string;
  onReschedule: (lessonId: string, startsAtIso: string, endsAtIso: string) => Promise<RescheduleResult>;
}) {
  const [lessons, setLessons] = useState(initialLessons);
  const [now, setNow] = useState<Date | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnRefs = useRef<(HTMLDivElement | null)[]>([]);
  const grabOffsetRef = useRef(0);

  // Re-sync with the server's version whenever fresh data arrives.
  useEffect(() => {
    setLessons(initialLessons);
  }, [initialLessons]);

  useEffect(() => {
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const nowOffsetPx = getTopOffsetPx(new Date(), timezone);
    scrollRef.current?.scrollTo({ top: Math.max(0, nowOffsetPx - 150), behavior: "instant" as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function showError(message: string) {
    setError(message);
    setTimeout(() => setError(null), 4000);
  }

  function handleDragStart(e: React.DragEvent<HTMLDivElement>, lessonId: string) {
    grabOffsetRef.current = e.clientY - e.currentTarget.getBoundingClientRect().top;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", lessonId); // Firefox won't start a drag without this
    setDraggingId(lessonId);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>, columnIndex: number) {
    e.preventDefault();
    const lessonId = draggingId;
    setDraggingId(null);
    if (!lessonId) return;

    const lesson = lessons.find((l) => l.id === lessonId);
    const columnEl = columnRefs.current[columnIndex];
    if (!lesson || !columnEl) return;

    // getBoundingClientRect() is already scroll-aware, so don't add scrollTop on top of it.
    const rect = columnEl.getBoundingClientRect();
    const offsetY = e.clientY - rect.top - grabOffsetRef.current;
    const rawMinutes = GRID_START_HOUR * 60 + (offsetY / PX_PER_HOUR) * 60;
    const snapped = Math.round(rawMinutes / SNAP_MINUTES) * SNAP_MINUTES;
    const clamped = Math.min(Math.max(snapped, 0), MINUTES_PER_DAY - SNAP_MINUTES);

    const originalStart = new Date(lesson.starts_at);
    const durationMs = new Date(lesson.ends_at).getTime() - originalStart.getTime();
    const newStart = zonedTimeToDate(days[columnIndex].key, clamped, timezone);
    const newEnd = new Date(newStart.getTime() + durationMs);

    if (newStart.getTime() === originalStart.getTime()) return; // dropped where it already was

    const previous = lessons;
    setSavingId(lesson.id);
    setLessons((current) =>
      current.map((l) => (l.id === lesson.id ? { ...l, starts_at: newStart.toISOString(), ends_at: newEnd.toISOString() } : l))
    );

    try {
      const result = await onReschedule(lesson.id, newStart.toISOString(), newEnd.toISOString());
      if (!result.success) {
        setLessons(previous);
        showError(result.message);
      }
    } catch (err) {
      console.error("Reschedule failed:", err);
      setLessons(previous);
      showError("Could not reschedule — please try again.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="min-w-[900px]">
        {error && <div className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</div>}

        <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: GRID_COLUMNS }}>
          <div />
          {days.map((day) => (
            <div key={day.key} className="border-l border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">{day.weekday}</p>
              <p className="mt-1 text-lg font-bold">{day.dayNumber}</p>
            </div>
          ))}
        </div>

        <div ref={scrollRef} className="max-h-[70vh] overflow-y-auto">
          <div className="relative grid" style={{ gridTemplateColumns: GRID_COLUMNS, height: GRID_TOTAL_HEIGHT }}>
            <div className="relative">
              {GRID_HOURS.map((hour) => (
                <div
                  key={hour}
                  className="absolute right-0 -translate-y-1/2 pr-2 text-right text-xs text-slate-400"
                  style={{ top: (hour - GRID_START_HOUR) * PX_PER_HOUR }}
                >
                  {new Intl.DateTimeFormat("en-US", { hour: "numeric" }).format(new Date(2000, 0, 1, hour))}
                </div>
              ))}
            </div>

            {days.map((day, columnIndex) => {
              const dayLessons = lessons.filter((l) => getDateKey(new Date(l.starts_at), timezone) === day.key);
              const dayBlocks = blocks.filter((b) => getDateKey(new Date(b.starts_at), timezone) === day.key);

              return (
                <div
                  key={day.key}
                  ref={(el) => {
                    columnRefs.current[columnIndex] = el;
                  }}
                  className="relative border-l border-slate-100"
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                  }}
                  onDrop={(e) => handleDrop(e, columnIndex)}
                >
                  {GRID_HOURS.map((hour) => (
                    <div key={hour} className="absolute inset-x-0 border-t border-slate-100" style={{ top: (hour - GRID_START_HOUR) * PX_PER_HOUR }} />
                  ))}

                  {dayBlocks.map((block) => {
                    const top = getTopOffsetPx(new Date(block.starts_at), timezone);
                    const height = getHeightPx(new Date(block.starts_at), new Date(block.ends_at));
                    return (
                      <div key={block.id} className="absolute inset-x-1 overflow-hidden rounded-lg border border-slate-300 bg-slate-100 p-1.5" style={{ top, height }}>
                        <p className="truncate text-xs font-semibold text-slate-600">{block.note || "Unavailable"}</p>
                      </div>
                    );
                  })}

                  {dayLessons.map((lesson) => {
                    const startsAt = new Date(lesson.starts_at);
                    const endsAt = new Date(lesson.ends_at);
                    const isLive = now !== null && startsAt <= now && now <= endsAt;
                    const isPast = now !== null && endsAt < now;
                    const isSaving = savingId === lesson.id;
                    const canDrag = !isLive && !isPast && savingId === null;
                    // Daily rooms expire an hour after the lesson ends, so stop offering the link after that.
                    const canJoin =
                      Boolean(lesson.video_room_url) && (now === null || endsAt.getTime() + 60 * 60 * 1000 > now.getTime());
                    const top = getTopOffsetPx(startsAt, timezone);
                    const height = getHeightPx(startsAt, endsAt);

                    return (
                      <div
                        key={lesson.id}
                        draggable={canDrag}
                        onDragStart={(e) => handleDragStart(e, lesson.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className={
                          "absolute inset-x-1 overflow-hidden rounded-lg border border-primary-light bg-primary-light p-1.5 " +
                          (canDrag ? "cursor-grab active:cursor-grabbing " : "cursor-default ") +
                          (draggingId === lesson.id ? "opacity-40" : "")
                        }
                        style={{ top, height }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <p className={"truncate text-[11px] font-semibold " + (isLive ? "text-emerald-600" : "text-primary-hover")}>
                            {isSaving ? "Saving…" : isLive ? "● Live now" : formatInTimezone(startsAt, timezone, { hour: "numeric", minute: "2-digit" })}
                          </p>
                          {canJoin && (
                            <Link
                              href={`${callPathPrefix}/${lesson.id}/call`}
                              draggable={false}
                              className="shrink-0 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-primary-hover"
                            >
                              Join
                            </Link>
                          )}
                        </div>
                        <p className="truncate text-xs font-bold text-slate-950">{lesson.label}</p>
                        {lesson.topic && height > 80 && <p className="truncate text-[11px] text-slate-500">{lesson.topic}</p>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}