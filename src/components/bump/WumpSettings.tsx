"use client";

import { useEffect, useState } from "react";
import { Bell, Link2, Shield } from "lucide-react";
import { detectPush, enablePush, usePush } from "@/lib/push";
import { wumpBackgroundCapable } from "@/lib/bumpBackground";
import { toast, useApp } from "@/store/app";
import {
  fetchWumpPrivacy,
  precisionLabel,
  saveWumpPrivacy,
  WUMP_PRIVACY_DEF,
  type WumpPrecision,
  type WumpPrivacy,
  type WumpInvitePolicy,
} from "@/lib/wumpPrivacy";
import type { BumpVisible } from "@/lib/bump";
import { WUMP } from "@/lib/wumpBrand";
import { WumpProfilePrivacy } from "./WumpProfileBits";
import WumpLookPanel from "./WumpLookPanel";
import { loadWumpUnits, saveWumpUnits, type WumpUnits } from "@/lib/wumpUnits";
import { WUMP_STYLE_LABEL, type WumpMapStyle } from "@/lib/geo";
import { WALKER_OUTFITS, buyOutfit, loadWalker, rankForXp, saveWalker } from "@/lib/wumpWalker";
import { loadMyMoji, saveMyMoji } from "@/lib/wumpMoji";
import { loadFriendHides, loadShareMode, saveShareMode, setFriendHide, setWumpGhost } from "@/lib/wumpShareMode";
import type { WumpShareMode } from "@/lib/wumpEdge";
import WumpQuietHours from "./WumpQuietHours";
import WumpAlertToggles from "./WumpAlertToggles";
import { cn } from "@/lib/utils";
import { privacyEventName, privacyFromRow } from "@/lib/hundred";
import LanguagePicker from "@/components/LanguagePicker";

export default function WumpSettings({ userId }: { userId: string }) {
  const [p, setP] = useState<WumpPrivacy | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchWumpPrivacy(userId).then(setP).catch(() => setP({ ...WUMP_PRIVACY_DEF }));
    const onPrivacy = (ev: Event) => {
      const patch = privacyFromRow((ev as CustomEvent).detail as Record<string, unknown>);
      if (!patch) return;
      setP((cur) => ({ ...(cur ?? WUMP_PRIVACY_DEF), ...(patch as Partial<WumpPrivacy>) }));
    };
    window.addEventListener(privacyEventName(), onPrivacy);
    return () => window.removeEventListener(privacyEventName(), onPrivacy);
  }, [userId]);

  const save = async (patch: Partial<WumpPrivacy>) => {
    if (!p) return;
    setBusy(true);
    try {
      const next = await saveWumpPrivacy(userId, patch, p);
      setP(next);
      toast("Wump privacy saved", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!p) return <div className="mx-auto h-48 max-w-xl animate-pulse rounded-2xl bg-side" />;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
        <LanguagePicker />
      </section>
      <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
        <div className="mb-1 flex items-center gap-2 text-sm font-bold">
          <Shield className="size-4 text-accent" /> {WUMP} privacy
        </div>
        <p className="mb-4 text-xs text-sub">
          Controls who sees your Live pin, how precise it is, and who can join via your invite links. Same account as Nexus.
        </p>

        <Toggle
          label="Allow location sharing"
          hint="Master switch — when off, Live / publish is blocked."
          checked={p.wump_share_enabled}
          disabled={busy}
          onChange={(v) => void save({ wump_share_enabled: v })}
        />

        <Field label="Default audience when you go Live">
          <Seg
            value={p.wump_default_visible}
            disabled={busy}
            onChange={(v) => void save({ wump_default_visible: v as BumpVisible })}
            options={[
              { id: "friends", label: "Friends" },
              { id: "family", label: "Family" },
              { id: "everyone", label: "Everyone nearby" },
            ]}
          />
        </Field>

        <Field label="Location precision">
          <Seg
            value={p.wump_precision}
            disabled={busy}
            onChange={(v) => void save({ wump_precision: v as WumpPrecision })}
            options={[
              { id: "exact", label: "Exact" },
              { id: "approx", label: "~100 m" },
              { id: "city", label: "City" },
            ]}
          />
          <p className="mt-1.5 text-[11px] text-sub">
            {precisionLabel(p.wump_precision)}. Friends see this fuzzed pin. A trail is off until you turn it on, and it uses this same precision.
          </p>
        </Field>

        <WumpQuietHours />
        <WumpAlertToggles />

        <Toggle
          label="Record my trail"
          hint="Keep the last 48 hours of your fuzzed pin. Changing precision or turning this off deletes it. Only you can see it until you share."
          checked={p.wump_record_trail}
          disabled={busy}
          onChange={(v) => void save(v ? { wump_record_trail: true } : { wump_record_trail: false, wump_share_trail: false })}
        />
        <Toggle
          label="Share trail with friends"
          hint="People who can already see your Live pin can see the recent trail. Off while you're not Live."
          checked={p.wump_share_trail}
          disabled={busy}
          onChange={(v) => void save(v ? { wump_share_trail: true, wump_record_trail: true } : { wump_share_trail: false })}
        />
        {p.wump_record_trail && (
          <button
            type="button"
            onClick={() => {
              if (!window.confirm("Delete your saved trail? Friends will stop seeing it.")) return;
              void import("@/lib/wumpTogether").then((m) => m.wumpClearTrail());
            }}
            className="mb-4 text-[11px] font-semibold text-sub underline-offset-2 hover:text-txt hover:underline"
          >
            Clear trail now
          </button>
        )}

        <Toggle
          label="Background Live"
          hint="Keep refreshing your pin while the app is in the background (standalone IPA / native)."
          checked={p.wump_allow_background}
          disabled={busy}
          onChange={(v) => void save({ wump_allow_background: v })}
        />
        <Toggle
          label="Nearby alerts"
          hint="Notify when friends enter your Live radius."
          checked={p.wump_allow_nearby_alerts}
          disabled={busy}
          onChange={(v) => void save({ wump_allow_nearby_alerts: v })}
        />

        <Field label="Who can redeem your invite links">
          <Seg
            value={p.wump_who_can_invite}
            disabled={busy}
            onChange={(v) => void save({ wump_who_can_invite: v as WumpInvitePolicy })}
            options={[
              { id: "everyone", label: "Anyone with link" },
              { id: "friends", label: "Open (friend req)" },
              { id: "nobody", label: "Nobody" },
            ]}
          />
        </Field>
      </section>

      <WumpNotifyCard />

      <WumpGhostBlock />
      <WumpHiddenFriends />

      <WumpWalkerOutfits userId={userId} />

      <WumpMapStyleBlock />

      <WumpUnitsBlock />

      <WumpLookPanel />

      <WumpProfilePrivacy userId={userId} />

      <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
        <div className="mb-1 flex items-center gap-2 text-sm font-bold">
          <Link2 className="size-4 text-accent" /> Two ways to use {WUMP}
        </div>
        <ul className="space-y-2 text-xs leading-relaxed text-sub">
          <li>
            <span className="font-semibold text-txt">Inside Nexus</span> — Apps → Wump (this screen). Same friends, DMs, and account.
          </li>
          <li>
            <span className="font-semibold text-txt">Standalone Wump app</span> — separate iOS IPA focused on the map + Live. Install from Releases; opens{" "}
            <code className="rounded bg-black/30 px-1">/wump/app</code>.
          </li>
        </ul>
      </section>
    </div>
  );
}

function WumpHiddenFriends() {
  const profiles = useApp((s) => s.profiles);
  const me = useApp((s) => s.userId);
  const friendships = useApp((s) => s.friendships);
  const ids = friendships
    .filter((row) => row.status === "accepted")
    .map((row) => (row.requester_id === me ? row.addressee_id : row.requester_id));
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    void loadFriendHides().then(setHidden);
  }, []);
  if (ids.length === 0) return null;
  return (
    <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
      <Field label="Hide your pin from">
        <p className="mb-2 text-[11px] text-sub">Those friends stay on your map. They stop seeing your Live pin.</p>
        <div className="space-y-1">
          {ids.map((id) => {
            const name = profiles[id]?.display_name || profiles[id]?.username || "Friend";
            const on = hidden.includes(id);
            return (
              <Toggle
                key={id}
                label={name}
                hint={on ? "Your pin is hidden from them." : "They can see your Live pin."}
                checked={on}
                onChange={(hide) => {
                  setHidden((cur) => (hide ? [...new Set([...cur, id])] : cur.filter((item) => item !== id)));
                  void setFriendHide(id, hide).then(() => {
                    window.dispatchEvent(new Event("wump-friend-hide"));
                  });
                }}
              />
            );
          })}
        </div>
      </Field>
    </section>
  );
}

function WumpGhostBlock() {
  const [mode, setMode] = useState<WumpShareMode>("precise");
  useEffect(() => {
    setMode(loadShareMode());
  }, []);
  const ghost = mode === "ghost";
  return (
    <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
      <Toggle
        label="Ghost mode"
        hint="Hide your Live pin from everyone. You can still see the map. Turning this off goes back to a precise pin."
        checked={ghost}
        onChange={(on) => {
          const next: WumpShareMode = on ? "ghost" : "precise";
          setMode(next);
          saveShareMode(next);
          void setWumpGhost(on);
          window.dispatchEvent(new CustomEvent("wump-share-mode", { detail: next }));
        }}
      />
    </section>
  );
}

function WumpWalkerOutfits({ userId }: { userId: string }) {
  const [walker, setWalker] = useState(() => loadWalker());
  const [outfit, setOutfit] = useState("plain");
  useEffect(() => {
    setOutfit(loadMyMoji(userId).outfit || "plain");
  }, [userId]);
  const rank = rankForXp(walker.xp);
  return (
    <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
      <Field label="Walking outfit">
        <p className="mb-2 text-[11px] text-sub">
          {rank.name} · {walker.coins} coins. Outfits bought here show on your map pin.
        </p>
        <div className="flex flex-wrap gap-2">
          {WALKER_OUTFITS.map((item) => {
            const owned = walker.unlocked.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={cn("rounded-full px-3 py-1.5 text-xs font-bold", outfit === item.id ? "ring-2 ring-white" : "")}
                style={{ background: item.color, color: "#120818" }}
                onClick={() => {
                  let nextWalker = walker;
                  if (!owned) {
                    const bought = buyOutfit(walker, item.id);
                    if (!bought.ok) {
                      toast(bought.reason || "Not enough coins", "info");
                      return;
                    }
                    nextWalker = saveWalker(bought.state);
                    setWalker(nextWalker);
                  }
                  const next = { ...loadMyMoji(userId), outfit: item.id };
                  saveMyMoji(next);
                  setOutfit(item.id);
                  window.dispatchEvent(new Event("wump-moji"));
                }}
              >
                {item.name}
                {owned ? "" : ` · ${item.cost}`}
              </button>
            );
          })}
        </div>
      </Field>
    </section>
  );
}

function WumpMapStyleBlock() {
  const [style, setStyle] = useState<WumpMapStyle>("streets");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("wump-map-style") as WumpMapStyle | null;
      if (saved === "streets" || saved === "dark") setStyle(saved);
    } catch {
      /* private mode */
    }
  }, []);
  return (
    <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
      <Field label="Map style">
        <Seg
          value={style}
          onChange={(value) => {
            const next: WumpMapStyle = value === "dark" ? "dark" : "streets";
            setStyle(next);
            try {
              localStorage.setItem("wump-map-style", next);
            } catch {
              /* private mode */
            }
            window.dispatchEvent(new CustomEvent("wump-map-style", { detail: next }));
          }}
          options={[
            { id: "streets", label: WUMP_STYLE_LABEL.streets },
            { id: "dark", label: WUMP_STYLE_LABEL.dark },
          ]}
        />
        <p className="mt-1.5 text-[11px] text-sub">Streets or dark tiles. Satellite stays on the map for Wump Plus.</p>
      </Field>
    </section>
  );
}

function WumpUnitsBlock() {
  const [units, setUnits] = useState<WumpUnits>("metric");
  useEffect(() => {
    setUnits(loadWumpUnits());
  }, []);
  return (
    <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
      <Field label="Distance units">
        <Seg
          value={units}
          onChange={(value) => setUnits(saveWumpUnits(value === "imperial" ? "imperial" : "metric"))}
          options={[
            { id: "metric", label: "Kilometres" },
            { id: "imperial", label: "Miles" },
          ]}
        />
        <p className="mt-1.5 text-[11px] text-sub">Nearby distance and Live speed use this on this device.</p>
      </Field>
    </section>
  );
}

function WumpNotifyCard() {
  const { state, busy } = usePush();
  useEffect(() => {
    void detectPush().then((st) => usePush.setState({ state: st }));
  }, []);
  const on = state === "on" || state === "native-push" || state === "native-local";
  const bg = wumpBackgroundCapable();
  return (
    <section className="rounded-2xl bg-side p-4 ring-1 ring-white/5">
      <div className="mb-1 flex items-center gap-2 text-sm font-bold">
        <Bell className="size-4 text-accent" /> Notifications & background
      </div>
      <p className="mb-3 text-xs text-sub">
        Get Wump messages and “friend is Live” alerts even when the app is closed.{" "}
        {bg ? "This app build keeps sharing your location in the background while you're Live." : "Background location sharing needs the latest Wump app from TestFlight."}
      </p>
      {on ? (
        <span className="text-sm font-semibold text-ok">
          On ✓{state === "native-local" ? " — banners while the app runs in the background" : ""}
        </span>
      ) : state === "denied" ? (
        <span className="text-sm text-dnd">Blocked — allow notifications for Wump in your phone settings.</span>
      ) : state === "ios-install" ? (
        <span className="text-sm text-sub">On iPhone, install the Wump app (or add this site to your Home Screen) to get notifications.</span>
      ) : state === "unsupported" ? (
        <span className="text-sm text-sub">Not supported in this browser.</span>
      ) : (
        <button type="button" disabled={busy} onClick={() => void enablePush()} className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
          {busy ? "Turning on…" : "Turn on notifications"}
        </button>
      )}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 text-[11px] font-bold tracking-wide text-sub uppercase">{label}</div>
      {children}
    </div>
  );
}

export function Seg({
  value,
  options,
  onChange,
  disabled,
}: {
  value: string;
  options: { id: string; label: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
            value === o.id ? "bg-accent text-white" : "bg-white/5 text-sub hover:bg-white/10",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="mb-3 flex w-full items-start gap-3 rounded-xl px-1 py-2 text-left hover:bg-hover disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-[11px] text-sub">{hint}</span>
      </span>
      <span className={cn("mt-0.5 h-6 w-10 shrink-0 rounded-full p-0.5 transition", checked ? "bg-accent" : "bg-white/15")}>
        <span className={cn("block size-5 rounded-full bg-white shadow transition", checked ? "translate-x-4" : "translate-x-0")} />
      </span>
    </button>
  );
}
