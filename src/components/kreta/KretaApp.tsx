"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ArrowLeft, CalendarDays, ClipboardList, ExternalLink, GraduationCap, LogOut, Palette, RefreshCw, UserX } from "lucide-react";
import { useKreta, useTheme } from "@/lib/kreta/store";
import { themeVars } from "@/lib/kreta/themes";
import { ymd } from "@/lib/kreta/week";
import AbsencesTab from "./AbsencesTab";
import GradesTab from "./GradesTab";
import PlannerTab from "./PlannerTab";
import ThemePanel from "./ThemePanel";
import TimetableTab from "./TimetableTab";
import { Card, head } from "./ui";
import { useK } from "./useK";

type Tab = "grades" | "timetable" | "planner" | "absences" | "look";

export default function KretaApp({ onBack }: { onBack?: () => void }) {
  const init = useKreta((s) => s.init);
  const ready = useKreta((s) => s.ready);
  const session = useKreta((s) => s.session);
  const demo = useKreta((s) => s.demo);
  const data = useKreta((s) => s.data);
  const status = useKreta((s) => s.status);
  const error = useKreta((s) => s.error);
  const partial = useKreta((s) => s.partial);
  const refresh = useKreta((s) => s.refresh);
  const signOut = useKreta((s) => s.signOut);
  const theme = useTheme();
  const { k } = useK();
  const [tab, setTab] = useState<Tab>("grades");
  useEffect(() => init(), [init]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [data.at, tab]);
  const today = ymd(now);
  const signedIn = !!session || demo;

  const root: CSSProperties = { ...(themeVars(theme) as CSSProperties), background: "var(--k-bg)", color: "var(--k-text)", fontFamily: "var(--k-body)" };
  const tabs: { id: Tab; label: string; Icon: typeof GraduationCap }[] = [
    { id: "grades", label: k("Marks"), Icon: GraduationCap },
    { id: "timetable", label: k("Timetable"), Icon: CalendarDays },
    { id: "planner", label: k("Planner"), Icon: ClipboardList },
    { id: "absences", label: k("Absences"), Icon: UserX },
    { id: "look", label: k("Look"), Icon: Palette },
  ];

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden" style={root}>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "var(--k-tex)", backgroundSize: "var(--k-tex-size)" }} />
      {theme.mark && (
        <div aria-hidden className="pointer-events-none absolute -right-2 -top-6 select-none text-[190px] font-black leading-none" style={{ ...head, color: "var(--k-accent)", opacity: 0.07 }}>
          {theme.mark}
        </div>
      )}

      <header className="relative z-10 flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: "var(--k-line)", paddingTop: "max(env(safe-area-inset-top), 10px)" }}>
        {onBack && (
          <button onClick={onBack} aria-label={k("Back")} className="grid size-9 place-items-center" style={{ color: "var(--k-sub)" }}>
            <ArrowLeft className="size-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-xl font-black leading-none" style={{ ...head, color: "var(--k-accent)" }}>
            KRÉTA
          </div>
          <div className="mt-0.5 truncate text-[11px]" style={{ color: "var(--k-sub)" }}>
            {signedIn ? (data.student ? `${data.student.name}${data.student.className ? ` · ${data.student.className}` : ""}` : demo ? k("Demo") : k("Student")) : k("Grade checker for e-KRÉTA")}
          </div>
        </div>
        {signedIn && (
          <>
            <button onClick={() => void refresh()} aria-label={k("Refresh")} disabled={status === "loading"} className="grid size-9 place-items-center" style={{ color: "var(--k-sub)" }}>
              <RefreshCw className={`size-[18px] ${status === "loading" ? "animate-spin" : ""}`} />
            </button>
            <button onClick={signOut} aria-label={k("Sign out")} className="grid size-9 place-items-center" style={{ color: "var(--k-sub)" }}>
              <LogOut className="size-[18px]" />
            </button>
          </>
        )}
      </header>

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3">
        <div className="mx-auto max-w-2xl">
          {!ready ? null : !signedIn && tab !== "look" ? (
            <Login />
          ) : (
            <>
              {demo && (
                <Card className="mb-3 !p-2.5 text-center text-xs font-bold" style={{ borderColor: "var(--k-warn)", color: "var(--k-warn)" }}>
                  {k("Demo data. These are not real marks.")}
                </Card>
              )}
              {error && (
                <Card className="mb-3 !p-2.5 text-xs font-semibold" style={{ borderColor: "var(--k-bad)", color: "var(--k-bad)" }} role="alert">
                  {k(error)}
                </Card>
              )}
              {partial.length > 0 && !error && (
                <Card className="mb-3 !p-2.5 text-xs" style={{ color: "var(--k-sub)" }}>
                  {k("Some parts did not load from KRÉTA. Use the refresh button to try again.")}
                </Card>
              )}
              {tab === "grades" && (status === "loading" && !data.at ? <Loading /> : <GradesTab data={data} theme={theme} now={now} />)}
              {tab === "timetable" && <TimetableTab data={data} today={today} />}
              {tab === "planner" && <PlannerTab data={data} today={today} />}
              {tab === "absences" && <AbsencesTab data={data} />}
              {tab === "look" && <ThemePanel />}
              {data.at > 0 && !demo && tab !== "look" && (
                <p className="mt-4 text-center text-[10px]" style={{ color: "var(--k-sub)" }}>
                  {k("Updated {t}", { t: new Date(data.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}
                </p>
              )}
            </>
          )}
        </div>
      </main>

      <nav className="relative z-10 grid grid-cols-5 border-t" style={{ borderColor: "var(--k-line)", background: "var(--k-surface)", paddingBottom: "max(env(safe-area-inset-bottom), 4px)" }} aria-label="KRÉTA">
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined} className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold transition" style={{ color: tab === id ? "var(--k-accent)" : "var(--k-sub)" }}>
            <Icon className="size-5" />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Loading() {
  const { k } = useK();
  return (
    <div className="py-16 text-center text-sm" style={{ color: "var(--k-sub)" }} role="status">
      {k("Loading your marks…")}
    </div>
  );
}

function Login() {
  const { k } = useK();
  const startLogin = useKreta((s) => s.startLogin);
  const finishLogin = useKreta((s) => s.finishLogin);
  const enterDemo = useKreta((s) => s.enterDemo);
  const status = useKreta((s) => s.status);
  const error = useKreta((s) => s.error);
  const [url, setUrl] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [keep, setKeep] = useState(true);
  const [local, setLocal] = useState<string | null>(null);

  const prepare = () => {
    setUrl(null);
    setLocal(null);
    startLogin().then(setUrl, (e: unknown) => setLocal(e instanceof Error ? e.message : "Could not start the sign-in."));
  };
  useEffect(prepare, []); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = status === "loading";
  const shown = local ?? error;
  const btn: CSSProperties = { background: "var(--k-accent)", color: "var(--k-on-accent)", borderRadius: "var(--k-radius)", ...head };
  return (
    <div className="space-y-4 pt-2">
      <div>
        <h1 className="text-4xl font-black leading-[0.95]" style={head}>
          {k("Your marks,")}
          <br />
          <span style={{ color: "var(--k-accent)" }}>{k("next gen.")}</span>
        </h1>
        <p className="mt-3 text-sm leading-snug" style={{ color: "var(--k-sub)" }}>
          {k("Sign in with your e-KRÉTA account. You log in on KRÉTA's own page, so Nexus never sees your password.")}
        </p>
      </div>

      <Card>
        <div className="mb-1 text-xs font-black" style={{ ...head, color: "var(--k-accent)" }}>
          {k("Step 1")}
        </div>
        <p className="mb-3 text-xs" style={{ color: "var(--k-sub)" }}>
          {k("Open the KRÉTA sign-in and log in as usual.")}
        </p>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="flex w-full items-center justify-center gap-2 px-4 py-3 text-sm font-black" style={btn}>
            {k("Open KRÉTA sign-in")} <ExternalLink className="size-4" />
          </a>
        ) : (
          <div className="py-3 text-center text-xs" style={{ color: "var(--k-sub)" }}>
            {local ? <button onClick={prepare} className="font-bold underline">{k("Try again")}</button> : k("Preparing…")}
          </div>
        )}
        <div className="mb-1 mt-4 text-xs font-black" style={{ ...head, color: "var(--k-accent)" }}>
          {k("Step 2")}
        </div>
        <p className="mb-2 text-xs" style={{ color: "var(--k-sub)" }}>
          {k("When the page stops (it may look blank or show an error), copy the whole address from the address bar and paste it here.")}
        </p>
        <textarea
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={3}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="https://mobil.e-kreta.hu/…?code=…"
          aria-label={k("Address from KRÉTA")}
          className="w-full resize-none border px-3 py-2 text-xs outline-none"
          style={{ background: "var(--k-surface2)", borderColor: "var(--k-line)", color: "var(--k-text)", borderRadius: "var(--k-radius)" }}
        />
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} style={{ accentColor: "var(--k-accent)" }} />
          {k("Keep me signed in on this device")}
        </label>
        {shown && (
          <p className="mt-2 text-xs font-semibold" style={{ color: "var(--k-bad)" }} role="alert">
            {k(shown)}
          </p>
        )}
        <button disabled={busy || !pasted.trim()} onClick={() => void finishLogin(pasted, keep)} className="mt-3 w-full px-4 py-3 text-sm font-black disabled:opacity-40" style={btn}>
          {busy ? k("Signing in…") : k("Continue")}
        </button>
      </Card>

      <button onClick={enterDemo} className="w-full border px-4 py-3 text-sm font-bold" style={{ borderColor: "var(--k-line)", borderRadius: "var(--k-radius)" }}>
        {k("Try it with demo data")}
      </button>
      <p className="text-center text-[10px] leading-snug" style={{ color: "var(--k-sub)" }}>
        {k("Unofficial and not affiliated with e-KRÉTA. Your sign-in stays on this device; Nexus only passes your requests to KRÉTA and stores nothing.")}
      </p>
    </div>
  );
}
