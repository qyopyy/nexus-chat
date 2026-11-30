"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useKreta } from "@/lib/kreta/store";
import type { KretaData, Lesson } from "@/lib/kreta/types";
import { nextLesson } from "@/lib/lessonNext";
import { minutesUntil } from "@/lib/pack35";
import { addDays, dayName, hhmm, shortDate, weekDays, weekStart } from "@/lib/kreta/week";
import { Card, Chip, Empty, head } from "./ui";
import { useK } from "./useK";

export default function TimetableTab({ data, today }: { data: KretaData; today: string }) {
  const { k, hu } = useK();
  const loadWeek = useKreta((s) => s.loadWeek);
  const [anchor, setAnchor] = useState(today);
  const days = useMemo(() => weekDays(anchor, 5), [anchor]);
  const [day, setDay] = useState(() => (weekDays(today, 5).includes(today) ? today : weekStart(today)));
  const shown = days.includes(day) ? day : days[0];

  useEffect(() => {
    void loadWeek(anchor);
  }, [anchor, loadWeek]);

  const byDay = useMemo(() => {
    const m = new Map<string, Lesson[]>();
    for (const l of data.lessons) (m.get(l.date) ?? m.set(l.date, []).get(l.date)!).push(l);
    for (const list of m.values()) list.sort((a, b) => a.start.localeCompare(b.start));
    return m;
  }, [data.lessons]);
  const lessons = byDay.get(shown) ?? [];
  const nowMs = Date.now();
  const upcoming = nextLesson(data.lessons, nowMs);

  return (
    <div className="space-y-3">
      {upcoming && (
        <Card className="!p-3">
          <div className="text-[11px] font-bold tracking-wide uppercase" style={{ color: "var(--k-accent)" }}>
            {upcoming.state === "now" ? k("Now") : k("Up next")}
          </div>
          <div className="mt-0.5 text-sm font-bold">{upcoming.subject}</div>
          <div className="text-[11px]" style={{ color: "var(--k-sub)" }}>
            {upcoming.state === "next" && minutesUntil(upcoming.start, nowMs) != null ? `${minutesUntil(upcoming.start, nowMs)} min · ` : ""}
            {hhmm(upcoming.start)}–{hhmm(upcoming.end)}
            {upcoming.room ? ` · ${upcoming.room}` : ""}
          </div>
        </Card>
      )}
      <div className="flex items-center justify-between">
        <button onClick={() => setAnchor(addDays(anchor, -7))} aria-label={k("Previous week")} className="p-2" style={{ color: "var(--k-sub)" }}>
          <ChevronLeft className="size-5" />
        </button>
        <button onClick={() => { setAnchor(today); setDay(today); }} className="text-xs font-bold" style={head}>
          {shortDate(days[0])} – {shortDate(days[4])}
        </button>
        <button onClick={() => setAnchor(addDays(anchor, 7))} aria-label={k("Next week")} className="p-2" style={{ color: "var(--k-sub)" }}>
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className="flex gap-2">
        {days.map((d) => (
          <div key={d} className="flex-1">
            <Chip active={d === shown} onClick={() => setDay(d)} label={dayName(d, hu)}>
              <span className="block text-center">
                {dayName(d, hu).slice(0, 3)}
                <span className="block text-[10px] font-normal opacity-80">{Number(d.slice(8))}{d === today ? " •" : ""}</span>
              </span>
            </Chip>
          </div>
        ))}
      </div>
      {!lessons.length ? (
        <Empty>{k("No lessons this day.")}</Empty>
      ) : (
        <ul className="space-y-2">
          {lessons.map((l) => {
            const live = !l.cancelled && Date.parse(l.start) <= nowMs && nowMs < Date.parse(l.end);
            return (
              <li key={l.id}>
                <Card className="flex items-center gap-3 !p-3" style={{ borderColor: live ? "var(--k-accent)" : undefined, opacity: l.cancelled ? 0.55 : 1 }}>
                  <div className="w-9 text-center">
                    <div className="text-2xl font-black leading-none" style={{ ...head, color: live ? "var(--k-accent)" : "var(--k-text)" }}>
                      {l.index ?? "·"}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold" style={{ textDecoration: l.cancelled ? "line-through" : "none" }}>
                      {l.subject}
                    </div>
                    <div className="truncate text-[11px]" style={{ color: "var(--k-sub)" }}>
                      {hhmm(l.start)}–{hhmm(l.end)}
                      {l.room ? ` · ${l.room}` : ""}
                      {l.substitute ? ` · ${l.substitute}` : l.teacher ? ` · ${l.teacher}` : ""}
                    </div>
                    {l.topic && <div className="mt-0.5 truncate text-[11px]">{l.topic}</div>}
                  </div>
                  {(l.cancelled || l.changed || live) && (
                    <span className="shrink-0 px-2 py-0.5 text-[10px] font-black" style={{ background: l.cancelled ? "var(--k-bad)" : live ? "var(--k-accent)" : "var(--k-warn)", color: live && !l.cancelled ? "var(--k-on-accent)" : "#000", borderRadius: "var(--k-radius)" }}>
                      {l.cancelled ? k("CANCELLED") : live ? k("NOW") : k("CHANGED")}
                    </span>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
