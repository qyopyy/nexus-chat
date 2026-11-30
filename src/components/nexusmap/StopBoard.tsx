"use client";

import { useEffect, useState } from "react";
import type { StopDTO } from "@/lib/transit/osm";
import { KIND_INFO, classifyLine, type Mode } from "@/lib/transit/types";
import { useT } from "@/lib/i18n/store";

type Row = { line: string; destination: string; at: string; minutes: number; lastAt: string | null; operator: string; mode: Mode };
type Board = { name: string; settlement: string; walkMin: number | null; source: string; at: string; rows: Row[]; error?: string };

const KIND_LABEL: Record<string, string> = {
  train: "Train station",
  hev: "HÉV station",
  suburban: "Train station",
  metro: "Metro station",
  tram: "Tram stop",
  trolley: "Trolleybus stop",
  bus: "Bus stop",
  ferry: "Ferry pier",
};

export default function StopBoard({ stop, from, onAlert, onDirections, onJourneys }: { stop: StopDTO; from: [number, number] | null; onAlert: () => void; onDirections: () => void; onJourneys: () => void }) {
  const t = useT();
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    const load = async () => {
      const fromQ = from ? `&from=${from[0].toFixed(5)},${from[1].toFixed(5)}` : "";
      try {
        const r = await fetch(`/api/transit/board?lat=${stop.lat}&lng=${stop.lng}&name=${encodeURIComponent(stop.name)}&mode=${encodeURIComponent(stop.mode)}${fromQ}`);
        const j = (await r.json()) as Board;
        if (gone) return;
        setBoard(j);
        setFailed(!r.ok);
      } catch {
        if (!gone) setFailed(true);
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => {
      gone = true;
      window.clearInterval(id);
    };
  }, [stop.id, stop.lat, stop.lng, stop.name, stop.mode, from?.[0], from?.[1]]);

  const rows = board?.rows ?? [];
  const lines = [...new Set(rows.map((r) => r.line).filter(Boolean))].slice(0, 8);
  const pills = lines.length ? lines : stop.refs.slice(0, 8);
  const place = KIND_LABEL[stop.mode] ?? "Stop";
  const settlement = board?.settlement || "";

  return (
    <div className="pr-8">
      <div className="truncate text-[22px] font-bold leading-tight">{stop.name}</div>
      <div className="mt-0.5 text-[13px] text-[var(--m-sub)]">{t(place)}</div>
      {pills.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {pills.map((line) => {
            const kind = classifyLine(line, rows.find((r) => r.line === line)?.mode ?? stop.mode, { operator: stop.operator ?? "" });
            return (
              <span key={line} className="grid h-7 min-w-7 place-items-center rounded-full px-2 text-[12px] font-extrabold text-white" style={{ background: KIND_INFO[kind].color }}>
                {line}
              </span>
            );
          })}
        </div>
      )}
      {board?.walkMin != null && (
        <button type="button" onClick={onDirections} className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#0a84ff] py-2.5 text-[15px] font-bold text-white active:scale-[.98]">
          <span aria-hidden>🚶</span>
          {t("{min} min", { min: board.walkMin })}
        </button>
      )}
      <div className="mt-4 text-[17px] font-bold">{t("Departures")}</div>
      {failed && !rows.length ? (
        <div className="mt-2 text-sm text-[var(--m-sub)]">{t("The timetable did not answer. It tries again every minute.")}</div>
      ) : !board ? (
        <div className="mt-2 text-sm text-[var(--m-sub)]">{t("Checking the next departures…")}</div>
      ) : !rows.length ? (
        <div className="mt-2 text-sm text-[var(--m-sub)]">{t("No more departures today.")}</div>
      ) : (
        <ul className="mt-1 divide-y divide-white/10">
          {rows.map((r, i) => (
            <li key={`${r.line}-${r.at}-${r.destination}-${i}`} className="flex items-start gap-3 py-2.5">
              <span className="grid h-8 min-w-8 place-items-center rounded-lg px-1.5 text-[13px] font-extrabold text-white" style={{ background: KIND_INFO[classifyLine(r.line, r.mode, { operator: r.operator })].color }}>
                {r.line}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{r.destination}</div>
                <div className="text-[12px] text-[var(--m-sub)]">
                  {r.minutes <= 0 ? t("Due") : t("in {min} min", { min: r.minutes })}
                  {r.lastAt ? ` · ${t("Last departure at {time}", { time: r.lastAt })}` : ""}
                </div>
              </div>
              <div className="text-[17px] font-semibold tabular-nums">{r.at}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 text-[11px] leading-snug text-[var(--m-sub)]">
        {t("Transit times from {source}. Updates every minute.", { source: board?.source || "menetrendek.hu" })}
      </div>
      {(settlement || stop.operator) && (
        <div className="mt-3 text-right text-[13px] leading-snug text-[var(--m-sub)]">
          {settlement && <div>{settlement}</div>}
          <div>{t("Hungary")}</div>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onAlert} className="flex-1 rounded-full bg-[var(--m-accent)] py-2.5 text-sm font-bold text-[var(--m-on-accent)] active:scale-[.98]">★ {t("Alert me about a line here")}</button>
        <button type="button" onClick={onDirections} className="rounded-full bg-[var(--m-card)] px-4 py-2.5 text-sm font-bold active:scale-[.98]">{t("Directions")}</button>
      </div>
      {(stop.mode === "train" || stop.mode === "hev" || stop.mode === "bus") && (
        <button type="button" onClick={onJourneys} className="mt-2 w-full rounded-full bg-[var(--m-card)] py-2.5 text-sm font-bold active:scale-[.98]">🧭 {t("Journeys from here")}</button>
      )}
    </div>
  );
}
