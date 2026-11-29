"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, CalendarDays, ClipboardList, GraduationCap, LogOut, Palette, RefreshCw, UserX } from "lucide-react";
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
          <div className="flex items-center gap-2 text-lg font-black leading-none" style={head}>
            <span className="grid size-6 place-items-center text-[13px]" style={{ background: "var(--k-accent)", color: "var(--k-on-accent)", borderRadius: "calc(var(--k-radius) / 2)" }}>
              N
            </span>
            <span>
              Nexus <span style={{ color: "var(--k-accent)" }}>KRÉTA</span>
            </span>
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
  const login = useKreta((s) => s.login);
  const enterDemo = useKreta((s) => s.enterDemo);
  const status = useKreta((s) => s.status);
  const error = useKreta((s) => s.error);
  const [schoolText, setSchoolText] = useState("");
  const [school, setSchool] = useState<{ code: string; name: string } | null>(null);
  const [list, setList] = useState<{ code: string; name: string }[]>([]);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [local, setLocal] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  // a school code typed by hand (klik035345001) is accepted as it is
  const typedCode = /^[a-z]{2,6}\d{3,}[a-z0-9]*$/i.test(schoolText.trim()) ? schoolText.trim().toLowerCase() : null;
  const code = school?.code ?? typedCode;

  const typeSchool = (v: string) => {
    setSchoolText(v);
    setSchool(null);
    if (timer.current) clearTimeout(timer.current);
    if (v.trim().length < 3) return setList([]);
    const my = ++seq.current;
    timer.current = setTimeout(async () => {
      try {
        const r = (await (await fetch(`/api/kreta/schools?q=${encodeURIComponent(v.trim())}`)).json()) as { schools?: { code: string; name: string }[] };
        if (my === seq.current) setList(r.schools ?? []);
      } catch {
        if (my === seq.current) setList([]);
      }
    }, 300);
  };

  const busy = status === "loading";
  const ready = !!code && user.trim().length >= 2 && pass.length > 0;
  const go = async () => {
    if (!ready || !code) return setLocal(k("Fill in your username, password and school."));
    setLocal(null);
    const ok = await login(user.trim(), pass, code, keep);
    if (!ok) setPass("");
  };
  const shown = local ?? error;
  const input: CSSProperties = { background: "var(--k-surface2)", borderColor: "var(--k-line)", color: "var(--k-text)", borderRadius: "var(--k-radius)" };
  const label = "mb-1 block text-[11px] font-bold";
  return (
    <form
      className="space-y-4 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <div>
        <h1 className="text-[40px] font-black leading-[0.95]" style={head}>
          {k("Your marks,")}
          <br />
          <span style={{ color: "var(--k-accent)" }}>{k("next gen.")}</span>
        </h1>
        <p className="mt-3 text-sm leading-snug" style={{ color: "var(--k-sub)" }}>
          {k("Sign in with your e-KRÉTA account to see your marks, timetable, homework and absences in one place.")}
        </p>
      </div>

      <Card className="space-y-3">
        <div className="relative">
          <label className={label} style={{ color: "var(--k-sub)" }} htmlFor="k-school">
            {k("School")}
          </label>
          <input id="k-school" value={school ? school.name : schoolText} onChange={(e) => typeSchool(e.target.value)} onBlur={() => setTimeout(() => setList([]), 150)} autoComplete="off" placeholder={k("Search your school or type its code")} className="w-full border px-3 py-2.5 text-sm outline-none" style={input} />
          {list.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto border p-1 shadow-xl" style={{ background: "var(--k-surface)", borderColor: "var(--k-line)", borderRadius: "var(--k-radius)" }}>
              {list.map((s) => (
                <li key={s.code}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setSchool(s); setList([]); }} className="block w-full px-3 py-2 text-left text-xs">
                    <span className="block font-bold">{s.name}</span>
                    <span style={{ color: "var(--k-sub)" }}>{s.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!code && schoolText.trim().length >= 3 && list.length === 0 && (
            <p className="mt-1 text-[10px]" style={{ color: "var(--k-sub)" }}>
              {k("Pick your school from the list, or type its code (like klik035345001).")}
            </p>
          )}
        </div>
        <div>
          <label className={label} style={{ color: "var(--k-sub)" }} htmlFor="k-user">
            {k("Username")}
          </label>
          <input id="k-user" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="w-full border px-3 py-2.5 text-sm outline-none" style={input} />
        </div>
        <div>
          <label className={label} style={{ color: "var(--k-sub)" }} htmlFor="k-pass">
            {k("Password")}
          </label>
          <div className="relative">
            <input id="k-pass" type={show ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" className="w-full border py-2.5 pl-3 pr-16 text-sm outline-none" style={input} />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-1 top-1/2 -translate-y-1/2 px-3 py-1 text-[11px] font-bold" style={{ color: "var(--k-sub)" }}>
              {show ? k("Hide") : k("Show")}
            </button>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} style={{ accentColor: "var(--k-accent)" }} />
          {k("Keep me signed in on this device")}
        </label>
        {shown && (
          <p className="text-xs font-semibold" style={{ color: "var(--k-bad)" }} role="alert">
            {k(shown)}
          </p>
        )}
        <button type="submit" disabled={busy} className="w-full px-4 py-3 text-sm font-black disabled:opacity-50" style={{ background: "var(--k-accent)", color: "var(--k-on-accent)", borderRadius: "var(--k-radius)", boxShadow: "0 10px 30px -10px var(--k-accent)", ...head }}>
          {busy ? k("Signing in…") : k("Sign in")}
        </button>
      </Card>

      <button type="button" onClick={enterDemo} className="w-full border px-4 py-3 text-sm font-bold" style={{ borderColor: "var(--k-line)", borderRadius: "var(--k-radius)" }}>
        {k("Try it with demo data")}
      </button>
      <p className="text-center text-[10px] leading-snug" style={{ color: "var(--k-sub)" }}>
        {k("Unofficial and not affiliated with e-KRÉTA. Your password goes straight to KRÉTA's own sign-in through Nexus and is never saved or logged. The sign-in stays on this device.")}
      </p>
    </form>
  );
}
