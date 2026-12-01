"use client";
import { useMemo } from "react";
import type { KretaData } from "@/lib/kreta/types";
import { shortDate } from "@/lib/kreta/week";
import { Card, Empty, head, Title } from "./ui";
import { useK } from "./useK";
import AbsenceWeeks from "./AbsenceWeeks";

export default function AbsencesTab({ data }: { data: KretaData }) {
  const { k } = useK();
  const list = useMemo(() => [...data.absences].sort((a, b) => b.date.localeCompare(a.date)), [data.absences]);
  const lessons = list.filter((a) => a.kind === "absence").length;
  const late = list.filter((a) => a.kind === "late");
  const lateMin = late.reduce((s, a) => s + a.minutes, 0);
  const unjustified = list.filter((a) => a.kind === "absence" && a.justified === "no").length;
  if (!list.length) return <Empty>{k("No absences. Nice.")}</Empty>;
  const stat = (n: number | string, label: string, color?: string) => (
    <Card className="flex-1 !p-3 text-center">
      <div className="text-3xl font-black leading-none" style={{ ...head, color: color ?? "var(--k-text)" }}>
        {n}
      </div>
      <div className="mt-1 text-[10px]" style={{ color: "var(--k-sub)" }}>
        {label}
      </div>
    </Card>
  );
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {stat(lessons, k("Lessons missed"))}
        {stat(unjustified, k("Not excused"), unjustified ? "var(--k-bad)" : undefined)}
        {stat(`${lateMin}′`, k("Minutes late"))}
      </div>
      <AbsenceWeeks data={data} />
      <div>
        <Title>{k("All entries")}</Title>
        <ul className="space-y-2">
          {list.map((a) => (
            <li key={a.id}>
              <Card className="flex items-center gap-3 !p-3">
                <div className="w-12 text-center text-xs font-bold" style={{ color: "var(--k-sub)" }}>
                  {shortDate(a.date)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{a.subject || (a.kind === "late" ? k("Late") : k("Absence"))}</div>
                  {a.note && (
                    <div className="truncate text-[11px]" style={{ color: "var(--k-sub)" }}>
                      {a.note}
                    </div>
                  )}
                </div>
                <span className="shrink-0 text-[11px] font-bold" style={{ color: a.justified === "yes" ? "var(--k-good)" : a.justified === "no" ? "var(--k-bad)" : "var(--k-sub)" }}>
                  {a.kind === "late" ? `${a.minutes}′ ` : ""}
                  {a.justified === "yes" ? k("Excused") : a.justified === "no" ? k("Not excused") : ""}
                </span>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
