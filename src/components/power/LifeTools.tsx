"use client";

import { useEffect, useMemo, useState } from "react";
import { useStored } from "@/components/apps/pro/kit";
import {
  PERIOD_LABEL, TEXT_TRANSFORMS, WORLD_CITIES, assessPassword, bestOverlap,
  contrastRatio, fixContrast, generatePassword, harmonies, meetingRows,
  meetingSummary, normalizeHex, overlapHint, textStats, transformText,
  wcagVerdicts, zonedTimeToUtc, type TextTransform,
} from "@/lib/powerLife";
import { CopyBtn, ExportBox, Row, StatRow, Tool, btn, field, ghost, label } from "./ui";

/* ------------------------------ Password lab ------------------------------ */

const SCORE_BAR = ["bg-red-500", "bg-orange-500", "bg-amber-400", "bg-lime-500", "bg-emerald-500"];

export function PasswordTool() {
  // Typed/generated passwords live in memory only — never persisted.
  const [typed, setTyped] = useState("");
  const [showTyped, setShowTyped] = useState(false);
  const [length, setLength] = useStored("power.password.length", 20);
  const [lower, setLower] = useStored("power.password.lower", true);
  const [upper, setUpper] = useStored("power.password.upper", true);
  const [digits, setDigits] = useStored("power.password.digits", true);
  const [symbols, setSymbols] = useStored("power.password.symbols", true);
  const [noAmbiguous, setNoAmbiguous] = useStored("power.password.noAmbiguous", false);
  const [generated, setGenerated] = useState("");

  const assessment = useMemo(() => assessPassword(typed), [typed]);
  const genAssessment = useMemo(() => assessPassword(generated), [generated]);
  const noClass = !lower && !upper && !digits && !symbols;
  const generate = () =>
    setGenerated(generatePassword({ length, lower, upper, digits, symbols, excludeAmbiguous: noAmbiguous }));

  const toggles: [string, boolean, (v: boolean) => void][] = [
    ["abc lower", lower, setLower],
    ["ABC upper", upper, setUpper],
    ["123 digits", digits, setDigits],
    ["#@! symbols", symbols, setSymbols],
    ["No look-alikes (Il1O0)", noAmbiguous, setNoAmbiguous],
  ];

  return (
    <Tool id="password" emoji="🔐" title="Password lab" blurb="Check a password's strength and generate fresh ones with your device's secure random source. Nothing you type or generate here is saved or sent anywhere — it never leaves this tab.">
      <label className={label} htmlFor="power-password-check">Check a password</label>
      <Row>
        <input
          id="power-password-check"
          type={showTyped ? "text" : "password"}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Type a password to test it…"
          autoComplete="off"
          className={`${field} min-w-48 flex-1`}
        />
        <button className={ghost} onClick={() => setShowTyped(!showTyped)}>{showTyped ? "Hide" : "Show"}</button>
        {typed && <button className={ghost} onClick={() => setTyped("")}>Clear</button>}
      </Row>

      {typed && (
        <>
          <div className="mt-3 flex items-center gap-3" aria-live="polite">
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/30" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={assessment.score}>
              <div className={`h-full rounded-full transition-all ${SCORE_BAR[assessment.score]}`} style={{ width: `${(assessment.score + 1) * 20}%` }} />
            </div>
            <span className="text-sm font-bold">{assessment.label}</span>
          </div>
          <StatRow stats={[
            ["Length", assessment.length],
            ["Entropy", `~${Math.round(assessment.entropyBits)} bits`],
            ["Character types", `${assessment.classCount}/4`],
            ["Crack ballpark", assessment.crackTimeLabel.replace(" (rough offline-guessing ballpark)", "")],
          ]} />
          <p className="mt-2 text-xs text-sub">Crack time is a rough offline-guessing ballpark (fast hash, ~10 billion guesses/sec) — real attackers also try leaked-password lists first, so uniqueness matters as much as strength.</p>
          {assessment.warnings.map((w) => (
            <p key={w} className="mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-200">⚠️ {w}</p>
          ))}
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {assessment.checks.map((c) => (
              <li key={c.id} className="rounded-xl bg-black/20 px-3 py-2 text-sm">
                <span aria-hidden>{c.ok ? "✅" : "⬜"}</span> {c.label}
                {!c.ok && <span className="block text-xs text-sub">{c.hint}</span>}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-5 border-t border-white/10 pt-4">
        <span className={label}>Generate a new one</span>
        <Row>
          <label className="flex items-center gap-2 text-sm">
            Length <span className="font-bold tabular-nums">{length}</span>
            <input type="range" min={8} max={64} value={length} onChange={(e) => setLength(Number(e.target.value))} aria-label="Generated password length" className="w-40 accent-current" />
          </label>
        </Row>
        <div className="mt-2 flex flex-wrap gap-2">
          {toggles.map(([text, value, set]) => (
            <label key={text} className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-black/25 px-3 py-2 text-sm">
              <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} /> {text}
            </label>
          ))}
        </div>
        {noClass && <p className="mt-2 rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">Pick at least one character type.</p>}
        <Row>
          <button className={`${btn} mt-3`} disabled={noClass} onClick={generate}>{generated ? "↻ Generate another" : "Generate password"}</button>
          {generated && <span className="mt-3 text-sm text-sub">~{Math.round(genAssessment.entropyBits)} bits · {genAssessment.label}</span>}
        </Row>
        {generated && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5">
            <code className="min-w-0 flex-1 break-all font-mono text-sm">{generated}</code>
            <CopyBtn text={generated}>Copy</CopyBtn>
          </div>
        )}
      </div>
    </Tool>
  );
}

/* ------------------------------ Text toolkit ------------------------------ */

function formatMinutes(mins: number): string {
  if (mins === 0) return "0 min";
  if (mins < 1) return `${Math.max(1, Math.round(mins * 60))} sec`;
  return `${Math.round(mins * 10) / 10} min`;
}

export function TextTool() {
  const [draft, setDraft] = useStored("power.text.draft", "");
  const [result, setResult] = useState("");
  const stats = useMemo(() => textStats(draft), [draft]);
  const apply = (mode: TextTransform) => setResult(transformText(draft, mode));

  return (
    <Tool id="text" emoji="✍️" title="Text toolkit" blurb="Live word counts and reading time, plus one-tap clean-ups: case changes, slugify, dedupe and sort lines. Your draft is saved on this device.">
      <label className={label} htmlFor="power-text-draft">Your text</label>
      <textarea
        id="power-text-draft"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={6}
        placeholder="Paste or type text — lyrics, a post, a list, anything…"
        className={field}
      />
      <StatRow stats={[
        ["Words", stats.words],
        ["Characters", stats.chars],
        ["Sentences", stats.sentences],
        ["Paragraphs", stats.paragraphs],
      ]} />
      <StatRow stats={[
        ["Reading time", formatMinutes(stats.readingMinutes)],
        ["Speaking time", formatMinutes(stats.speakingMinutes)],
        ["Unique words", stats.uniqueWords],
        ["Avg word", stats.words ? `${stats.avgWordLength} chars` : "—"],
      ]} />
      {stats.longestWord && <p className="mt-2 text-xs text-sub">Longest word: <span className="font-semibold text-white">{stats.longestWord}</span> · {stats.charsNoSpaces} characters without spaces · {stats.lines} lines</p>}

      <span className={`${label} mt-4`}>Transform</span>
      <div className="flex flex-wrap gap-2">
        {TEXT_TRANSFORMS.map((t) => (
          <button key={t.id} className={ghost} disabled={!draft} onClick={() => apply(t.id)}>{t.label}</button>
        ))}
      </div>
      {result && (
        <>
          <ExportBox title="Result" text={result} />
          <Row>
            <button className={`${ghost} mt-2`} onClick={() => { setDraft(result); setResult(""); }}>Use as draft</button>
            <button className={`${ghost} mt-2`} onClick={() => setResult("")}>Dismiss</button>
          </Row>
        </>
      )}
    </Tool>
  );
}

/* --------------------------- World clock planner --------------------------- */

export function WorldClockTool() {
  const [homeZone, setHomeZone] = useStored("power.worldclock.home", "Europe/Budapest");
  const [date, setDate] = useStored("power.worldclock.date", "");
  const [time, setTime] = useStored("power.worldclock.time", "18:00");
  const [selected, setSelected] = useStored<string[]>(
    "power.worldclock.cities",
    ["Europe/Budapest", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Tokyo"],
  );

  // Default to today (client-side only, avoids SSR date mismatch).
  useEffect(() => {
    if (!date) setDate(new Date().toLocaleDateString("en-CA"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cities = WORLD_CITIES.filter((c) => selected.includes(c.zone));
  const instant = date && time ? zonedTimeToUtc(date, time, homeZone) : null;
  const rows = instant ? meetingRows(instant, cities, homeZone) : [];
  const best = date ? bestOverlap(date, homeZone, cities) : null;
  const homeCity = WORLD_CITIES.find((c) => c.zone === homeZone)?.city ?? homeZone;
  const toggle = (zone: string) =>
    setSelected(selected.includes(zone) ? selected.filter((z) => z !== zone) : [...selected, zone]);

  return (
    <Tool id="world-clock" emoji="🌍" title="World clock & meeting planner" blurb="Pick a home time and see what o'clock that is for everyone else — daylight saving handled properly, night hours flagged.">
      <Row>
        <label className="text-xs text-sub">Home city
          <select value={homeZone} onChange={(e) => setHomeZone(e.target.value)} className="mt-1 block rounded-xl bg-black/25 px-3 py-2.5 text-sm text-white" aria-label="Home city">
            {WORLD_CITIES.map((c) => <option key={c.zone} value={c.zone}>{c.city}</option>)}
          </select>
        </label>
        <label className="text-xs text-sub">Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-xl bg-black/25 px-3 py-2.5 text-sm" aria-label="Meeting date" />
        </label>
        <label className="text-xs text-sub">Home time
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 block rounded-xl bg-black/25 px-3 py-2.5 text-sm" aria-label="Home time" />
        </label>
      </Row>

      <span className={`${label} mt-4`}>Cities to include</span>
      <div className="flex flex-wrap gap-1.5">
        {WORLD_CITIES.map((c) => {
          const on = selected.includes(c.zone);
          return (
            <button
              key={c.zone}
              onClick={() => toggle(c.zone)}
              aria-pressed={on}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold active:opacity-80 ${on ? "bg-accent text-white" : "bg-black/25 text-sub hover:text-white"}`}
            >
              {c.city}
            </button>
          );
        })}
      </div>

      {rows.length > 0 ? (
        <>
          <ul className="mt-4 space-y-2">
            {rows.map((r) => (
              <li key={r.zone} className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2.5 text-sm ${r.awkward ? "bg-amber-500/15" : "bg-black/20"}`}>
                <span className="min-w-28 flex-1 font-semibold">{r.city}{r.zone === homeZone ? " 🏠" : ""}</span>
                <span className="font-mono text-base font-bold tabular-nums">{r.time}</span>
                <span className="text-sub">{r.date}{r.dayOffset !== 0 ? ` (${r.dayOffset > 0 ? "+" : ""}${r.dayOffset} day)` : ""}</span>
                <span className="text-xs">{PERIOD_LABEL[r.period]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 rounded-xl bg-black/20 px-3 py-2.5 text-sm" aria-live="polite">{overlapHint(rows)}</p>
          {best && (
            <p className="mt-2 text-sm text-sub">
              Best overlap that day: <button className="font-bold text-white underline decoration-dotted" onClick={() => setTime(best.homeTime)}>{best.homeTime} {homeCity} time</button>
              {" "}— civilised hours (08:00–18:00) in {best.civilised}/{best.total} selected cities. Tap to use it.
            </p>
          )}
          <ExportBox title="Copy-ready summary" text={meetingSummary(rows, homeCity)} />
        </>
      ) : (
        <p className="mt-4 rounded-xl bg-black/20 px-3 py-3 text-sm text-sub">Pick a date and at least one city to see the converted times.</p>
      )}
    </Tool>
  );
}

/* -------------------------- Contrast & palette -------------------------- */

function ColourField({ title, value, onChange }: { title: string; value: string; onChange: (v: string) => void }) {
  const valid = normalizeHex(value);
  return (
    <div className="min-w-40 flex-1">
      <span className={label}>{title}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={valid ?? "#000000"}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${title} colour picker`}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-xl bg-black/25 p-1"
        />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${title} hex value`}
          spellCheck={false}
          className={`${field} font-mono`}
          placeholder="#7c5cff"
        />
      </div>
      {!valid && <p className="mt-1 text-xs text-red-300">Enter a hex colour like #7c5cff</p>}
    </div>
  );
}

function Verdict({ ok, text }: { ok: boolean; text: string }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${ok ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"}`}>
      {ok ? "✓" : "✗"} {text}
    </span>
  );
}

export function ContrastTool() {
  const [fg, setFg] = useStored("power.contrast.fg", "#b7a6ff");
  const [bg, setBg] = useStored("power.contrast.bg", "#17131f");
  const fgHex = normalizeHex(fg);
  const bgHex = normalizeHex(bg);
  const ratio = fgHex && bgHex ? contrastRatio(fgHex, bgHex) : null;
  const verdicts = ratio !== null ? wcagVerdicts(ratio) : null;
  const fix = fgHex && bgHex ? fixContrast(fgHex, bgHex, 4.5) : null;
  const palette = fgHex ? harmonies(fgHex) : null;

  const harmonyRows: [string, string[]][] = palette
    ? [
        ["Complementary", palette.complementary],
        ["Analogous", palette.analogous],
        ["Triadic", palette.triadic],
        ["Monochromatic", palette.monochromatic],
      ]
    : [];

  return (
    <Tool id="contrast" emoji="🎨" title="Contrast & palette studio" blurb="Check that text stays readable on any background (WCAG AA/AAA), auto-fix colours that fail, and spin palette harmonies from a base colour — handy for picking profile, username and theme colours that actually read well.">
      <Row>
        <ColourField title="Text / foreground" value={fg} onChange={setFg} />
        <ColourField title="Background" value={bg} onChange={setBg} />
        <button className={`${ghost} mt-5`} disabled={!fgHex || !bgHex} onClick={() => { if (fgHex && bgHex) { setFg(bgHex); setBg(fgHex); } }}>⇄ Swap</button>
      </Row>

      {fgHex && bgHex && ratio !== null && verdicts ? (
        <>
          <div className="mt-4 rounded-2xl p-5" style={{ backgroundColor: bgHex, color: fgHex }}>
            <p className="text-2xl font-bold">Large text preview — Nexus</p>
            <p className="mt-1 text-sm">Normal text preview: the quick brown fox jumps over the lazy dog. 0123456789</p>
          </div>
          <StatRow stats={[
            ["Contrast ratio", `${ratio.toFixed(2)} : 1`],
            ["Foreground", fgHex],
            ["Background", bgHex],
            ["AA normal", verdicts.aaNormal ? "✅ Pass" : "❌ Fail"],
          ]} />
          <div className="mt-3 flex flex-wrap gap-2" aria-live="polite">
            <Verdict ok={verdicts.aaNormal} text="AA normal text (4.5:1)" />
            <Verdict ok={verdicts.aaLarge} text="AA large text (3:1)" />
            <Verdict ok={verdicts.aaaNormal} text="AAA normal text (7:1)" />
            <Verdict ok={verdicts.aaaLarge} text="AAA large text (4.5:1)" />
          </div>
          {fix && fix.direction !== "none" && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2.5 text-sm">
              <span className="h-6 w-6 shrink-0 rounded-lg border border-white/20" style={{ backgroundColor: fix.hex }} aria-hidden />
              <span className="flex-1">
                One-click fix: {fix.direction} the text to <code className="font-mono font-bold">{fix.hex}</code> for {fix.ratio.toFixed(2)}:1 (passes AA).
              </span>
              <button className={btn} onClick={() => setFg(fix.hex)}>Apply fix</button>
            </div>
          )}
          {fix?.direction === "none" && <p className="mt-3 text-sm text-emerald-300">✅ Already passes AA for normal text — no fix needed.</p>}
        </>
      ) : (
        <p className="mt-4 rounded-xl bg-black/20 px-3 py-3 text-sm text-sub">Enter two valid hex colours to see the contrast verdict.</p>
      )}

      {palette && fgHex && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <span className={label}>Palette harmonies from {fgHex}</span>
          <p className="mb-3 text-xs text-sub">Tap a swatch to use it as the foreground, or copy its hex for your profile/theme.</p>
          <div className="space-y-3">
            {harmonyRows.map(([name, colours]) => (
              <div key={name}>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-sub">{name}</div>
                <div className="flex flex-wrap gap-2">
                  {colours.map((hex, i) => (
                    <div key={`${hex}-${i}`} className="flex items-center gap-1 rounded-xl bg-black/25 p-1.5">
                      <button
                        onClick={() => setFg(hex)}
                        aria-label={`Use ${hex} as foreground`}
                        title={`Use ${hex} as foreground`}
                        className="h-9 w-9 rounded-lg border border-white/20 active:opacity-80"
                        style={{ backgroundColor: hex }}
                      />
                      <code className="px-1 font-mono text-xs">{hex}</code>
                      <CopyBtn text={hex} className="px-2 py-1.5 text-xs">Copy</CopyBtn>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Tool>
  );
}
