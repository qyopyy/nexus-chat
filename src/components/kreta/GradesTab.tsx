"use client";
import { useMemo, useState } from "react";
import { ChevronDown, Target, TrendingDown, TrendingUp } from "lucide-react";
import { bySubject, distribution, gradeWord, overallAverage, roundedMark, runningAverage, whatNeeded, counts, type Period, type SubjectRow } from "@/lib/kreta/grades";
import { gradeColor, type KTheme } from "@/lib/kreta/themes";
import type { KretaData } from "@/lib/kreta/types";
import { shortDate } from "@/lib/kreta/week";
import { Card, Chip, Empty, head, Mark, Spark, Title } from "./ui";
import { useK } from "./useK";
import { TermCard } from "@/components/round/DeskCards";

const fmt = (n: number | null, hu: boolean) => (n == null ? "–" : (Math.round(n * 100) / 100).toFixed(2).replace(".", hu ? "," : "."));

export default function GradesTab({ data, theme, now }: { data: KretaData; theme: KTheme; now: Date }) {
  const { k, hu } = useK();
  const [period, setPeriod] = useState<Period>("year");
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => bySubject(data.grades, period, now), [data.grades, period, now]);
  const overall = overallAverage(rows);
  const dist = useMemo(() => distribution(data.grades.filter((g) => rows.some((r) => r.subject === g.subject && r.grades.includes(g)))), [data.grades, rows]);
  const line = useMemo(() => runningAverage(rows.flatMap((r) => r.grades)), [rows]);
  const maxD = Math.max(1, ...Object.values(dist));
  const conduct = data.grades.filter((g) => g.conduct && g.text).sort((a, b) => b.date.localeCompare(a.date))[0];
  const recent = useMemo(() => rows.flatMap((r) => r.grades).filter(counts).sort((a, b) => b.recorded.localeCompare(a.recorded) || b.date.localeCompare(a.date)).slice(0, 6), [rows]);

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(["year", "h1", "h2", "all"] as Period[]).map((p) => (
          <Chip key={p} active={period === p} onClick={() => setPeriod(p)}>
            {k(p === "year" ? "This year" : p === "h1" ? "1st half" : p === "h2" ? "2nd half" : "Everything")}
          </Chip>
        ))}
      </div>

      <TermCard
        today={now.toISOString().slice(0, 10)}
        subjects={rows.map((row) => ({ subject: row.subject, average: row.avg, marks: row.count }))}
        homework={data.homework.map((item) => ({ subject: item.subject, due: item.due, text: item.text }))}
      />

      {!rows.length ? (
        <Empty>{k("No marks in this period yet.")}</Empty>
      ) : (
        <>
          <Card style={{ borderColor: "color-mix(in srgb, var(--k-accent) 55%, var(--k-line))", background: "linear-gradient(135deg, color-mix(in srgb, var(--k-accent) 20%, var(--k-surface)), var(--k-surface) 72%)" }}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold" style={{ color: "var(--k-sub)", ...head }}>
                  {k("Average")}
                </div>
                <div className="text-6xl font-black leading-none" style={{ color: gradeColor(overall, theme), ...head }}>
                  {fmt(overall, hu)}
                </div>
                <div className="mt-1 text-xs" style={{ color: "var(--k-sub)" }}>
                  {k("Rounds to {n}", { n: roundedMark(overall) ?? "–" })} · {k("{n} subjects", { n: rows.length })}
                </div>
              </div>
              <div className="flex h-16 items-end gap-1.5" aria-label={k("How many of each mark")}>
                {([1, 2, 3, 4, 5] as const).map((v) => (
                  <div key={v} className="flex flex-col items-center gap-1">
                    <span className="text-[10px]" style={{ color: "var(--k-sub)" }}>
                      {dist[v]}
                    </span>
                    <div style={{ width: 16, height: Math.max(3, (dist[v] / maxD) * 36), background: gradeColor(v, theme), borderRadius: 3 }} />
                    <span className="text-[10px] font-bold">{v}</span>
                  </div>
                ))}
              </div>
            </div>
            {line.length > 1 && (
              <div className="mt-3">
                <Spark points={line.map((p) => p.avg)} color={theme.accent} />
              </div>
            )}
          </Card>

          {recent.length > 0 && (
            <div>
              <Title>{k("Latest marks")}</Title>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {recent.map((g) => (
                  <Card key={g.id} className="w-36 shrink-0 !p-3">
                    <div className="flex items-center gap-2">
                      <Mark value={g.value} text={g.text} color={gradeColor(g.value, theme)} size={32} />
                      <div className="min-w-0 text-[11px] leading-tight" style={{ color: "var(--k-sub)" }}>
                        {shortDate(g.date)}
                        {g.weight !== 100 && <span className="font-bold" style={{ color: "var(--k-warn)" }}> {g.weight}%</span>}
                      </div>
                    </div>
                    <div className="mt-2 truncate text-xs font-bold">{g.subject}</div>
                    <div className="truncate text-[11px]" style={{ color: "var(--k-sub)" }}>
                      {g.topic || g.mode}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          <div>
            <Title>{k("Subjects")}</Title>
            <div className="space-y-2">
              {rows.map((r) => (
                <SubjectCard key={r.subject} row={r} theme={theme} open={open === r.subject} onToggle={() => setOpen(open === r.subject ? null : r.subject)} />
              ))}
            </div>
          </div>

          {conduct && (
            <Card>
              <Title>{k("Conduct and diligence")}</Title>
              <p className="text-sm">{conduct.text}</p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function SubjectCard({ row, theme, open, onToggle }: { row: SubjectRow; theme: KTheme; open: boolean; onToggle: () => void }) {
  const { k, hu } = useK();
  const color = gradeColor(row.avg, theme);
  return (
    <Card className="!p-0 overflow-hidden">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 p-3 text-left">
        <Mark value={row.avg == null ? null : roundedMark(row.avg)} color={color} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{row.subject}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]" style={{ color: "var(--k-sub)" }}>
            <span>
              {fmt(row.avg, hu)} · {k("{n} marks", { n: row.count })}
            </span>
            {row.trend != null && Math.abs(row.trend) >= 0.05 && (
              <span className="inline-flex items-center gap-0.5" style={{ color: row.trend > 0 ? "var(--k-good)" : "var(--k-bad)" }}>
                {row.trend > 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
                {row.trend > 0 ? "+" : ""}
                {fmt(row.trend, hu)}
              </span>
            )}
            {row.result && (
              <span className="font-bold" style={{ color: "var(--k-accent)" }}>
                {row.result.kind === "endyear" ? k("Year-end") : k("Half-year")}: {row.result.value}
              </span>
            )}
          </div>
        </div>
        <ChevronDown className="size-4 transition" style={{ transform: open ? "rotate(180deg)" : "none", color: "var(--k-sub)" }} />
      </button>
      {open && (
        <div className="space-y-3 border-t px-3 pb-3 pt-2" style={{ borderColor: "var(--k-line)" }}>
          <ul className="space-y-1.5">
            {row.grades.map((g) => (
              <li key={g.id} className="flex items-center gap-2.5">
                <Mark value={g.value} text={g.text} color={gradeColor(g.value, theme)} size={28} />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-xs font-semibold">
                    {g.topic || g.mode || gradeWord(g.value)}
                    {g.kind === "halfyear" && ` · ${k("Half-year")}`}
                    {g.kind === "endyear" && ` · ${k("Year-end")}`}
                  </div>
                  <div className="truncate text-[11px]" style={{ color: "var(--k-sub)" }}>
                    {shortDate(g.date)} · {g.mode}
                    {g.teacher ? ` · ${g.teacher}` : ""}
                  </div>
                </div>
                {g.weight !== 100 && (
                  <span className="text-[11px] font-bold" style={{ color: "var(--k-warn)" }}>
                    {g.weight}%
                  </span>
                )}
              </li>
            ))}
          </ul>
          <Goal row={row} />
        </div>
      )}
    </Card>
  );
}

/** "What do I need for a 5?" for one subject. */
function Goal({ row }: { row: SubjectRow }) {
  const { k } = useK();
  const [target, setTarget] = useState(5);
  const [weight, setWeight] = useState(100);
  const need = useMemo(() => whatNeeded(row.grades, target - 0.5, weight), [row.grades, target, weight]);
  const marks = row.grades.filter(counts).length;
  return (
    <div className="border p-3" style={{ borderColor: "var(--k-line)", background: "var(--k-surface2)", borderRadius: "var(--k-radius)" }}>
      <div className="mb-2 flex items-center gap-1.5 text-xs font-bold">
        <Target className="size-3.5" style={{ color: "var(--k-accent)" }} /> {k("What do I need?")}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px]" style={{ color: "var(--k-sub)" }}>
          {k("I want a")}
        </span>
        {[2, 3, 4, 5].map((v) => (
          <Chip key={v} active={target === v} onClick={() => setTarget(v)}>
            {v}
          </Chip>
        ))}
        <span className="ml-1 text-[11px]" style={{ color: "var(--k-sub)" }}>
          {k("next mark counts")}
        </span>
        {[100, 200].map((w) => (
          <Chip key={w} active={weight === w} onClick={() => setWeight(w)}>
            {w}%
          </Chip>
        ))}
      </div>
      <p className="mt-2 text-xs leading-snug">
        {!marks
          ? k("There are no marks yet, so any mark starts the average.")
          : need.already
            ? k("You are already there. Keep it up.")
            : !need.reachable
              ? k("Not reachable with fewer than 40 more marks.")
              : need.single != null
                ? weight === 200 ? k("One 200% mark of {v} or better is enough.", { v: need.single }) : k("One mark of {v} or better is enough.", { v: need.single })
                : k("You need {n} fives in a row.", { n: need.fives ?? 0 })}
      </p>
      <p className="mt-1 text-[10px]" style={{ color: "var(--k-sub)" }}>
        {k("Counts as {t} from {a}. Your teacher decides the real result.", { t: target, a: (target - 0.5).toFixed(2) })}
      </p>
    </div>
  );
}
