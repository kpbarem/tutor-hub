"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function CalendarScrollContainer({ scrollToPx, children }: { scrollToPx: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.scrollTo({ top: scrollToPx, behavior: "instant" as ScrollBehavior });
  }, [scrollToPx]);

  return (
    <div ref={ref} className="max-h-[70vh] overflow-y-auto">
      {children}
    </div>
  );
}