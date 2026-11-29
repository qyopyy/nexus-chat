"use client";
import type { KretaData } from "@/lib/kreta/types";
import { daysBetween, shortDate } from "@/lib/kreta/week";
import { Card, Empty, head, Title } from "./ui";
import { useK } from "./useK";

function due(k: ReturnType<typeof useK>["k"], d: number): string {
  if (d < 0) return k("{n} days ago", { n: -d });
  if (d === 0) return k("Today");
  if (d === 1) return k("Tomorrow");
  return k("In {n} days", { n: d });
}

/** Homework and announced tests, soonest first. */
export default function PlannerTab({ data, today }: { data: KretaData; today: string }) {
  const kk = useK();
  const { k } = kk;
  const tests = data.tests.filter((t) => t.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const hw = data.homework.filter((h) => h.due.slice(0, 10) >= today).sort((a, b) => a.due.localeCompare(b.due));
  return (
    <div className="space-y-5">
      <section>
        <Title>{k("Tests coming up")}</Title>
        {!tests.length ? (
          <Empty>{k("No announced tests.")}</Empty>
        ) : (
          <ul className="space-y-2">
            {tests.map((t) => {
              const d = daysBetween(today, t.date);
              return (
                <li key={t.id}>
                  <Card className="flex items-center gap-3 !p-3" style={{ borderColor: d <= 2 ? "var(--k-accent2)" : undefined }}>
                    <div className="w-12 text-center leading-none">
                      <div className="text-2xl font-black" style={{ ...head, color: d <= 2 ? "var(--k-accent2)" : "var(--k-text)" }}>
                        {Number(t.date.slice(8))}
                      </div>
                      <div className="mt-1 text-[10px]" style={{ color: "var(--k-sub)" }}>
                        {shortDate(t.date)}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{t.subject}</div>
                      <div className="truncate text-[11px]" style={{ color: "var(--k-sub)" }}>
                        {t.topic || t.mode}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] font-bold">{due(k, d)}</span>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <Title>{k("Homework")}</Title>
        {!hw.length ? (
          <Empty>{k("No homework due.")}</Empty>
        ) : (
          <ul className="space-y-2">
            {hw.map((h) => {
              const d = daysBetween(today, h.due.slice(0, 10));
              return (
                <li key={h.id}>
                  <Card className="!p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate text-sm font-bold">{h.subject}</div>
                      <span className="shrink-0 text-[11px] font-bold" style={{ color: d <= 1 ? "var(--k-warn)" : "var(--k-sub)" }}>
                        {due(k, d)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-snug">{h.text}</p>
                    {h.teacher && (
                      <div className="mt-1 text-[11px]" style={{ color: "var(--k-sub)" }}>
                        {h.teacher}
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
