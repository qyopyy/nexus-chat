"use client";

import { Check, X } from "lucide-react";
import { WUMP_HD, WUMP_STYLE_LABEL, type WumpMapStyle } from "@/lib/geo";
import type { MapPrefs } from "@/lib/mapPrefs";
import { allMapThemes } from "@/lib/mapThemes";
import { VEHICLES, VEHICLE_COLORS, vehicleHtml, type VehicleId } from "@/lib/navVehicles";
import type { Home } from "@/lib/homePlace";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import LanguagePicker from "@/components/LanguagePicker";
import CarFields from "./CarFields";

const STYLES: WumpMapStyle[] = ["streets", "dark", "satellite", "hybrid", "outdoors", "cycling", "terrain"];

/** Look & navigation settings: Nexus theme, map style, vehicle, voice, units, orientation. */
export default function MapSettings({
  prefs,
  effectiveStyle,
  set,
  onClose,
  signedIn,
  home,
  onSetHomeHere,
  onClearHome,
  onSignIn,
}: {
  prefs: MapPrefs;
  effectiveStyle: WumpMapStyle;
  set: (p: Partial<MapPrefs>) => void;
  onClose: () => void;
  signedIn: boolean;
  home: Home | null;
  onSetHomeHere: () => void;
  onClearHome: () => void;
  onSignIn: () => void;
}) {
  const t = useT();
  const themes = allMapThemes();
  const seg = "flex-1 rounded-xl px-3 py-2 text-sm font-semibold active:scale-[.98]";
  return (
    <div className="absolute inset-0 z-[760] flex flex-col justify-end bg-black/50 backdrop-blur-[2px]" onClick={onClose}>
      <div className="max-h-[88%] overflow-y-auto overscroll-contain rounded-t-[28px] bg-[var(--m-sheet)] text-[var(--m-txt)] shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}>
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[var(--m-sheet)] px-5 pt-4 pb-3 backdrop-blur-2xl">
          <h2 className="text-xl font-bold">{t("Map settings")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="grid size-9 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
            <X className="size-4" />
          </button>
        </div>

        <Section title={t("Nexus theme")}>
          <div className="grid grid-cols-3 gap-2.5">
            {themes.map((th) => {
              const on = prefs.theme === th.id;
              return (
                <button key={th.id} type="button" onClick={() => set({ theme: th.id })} aria-pressed={on} className={cn("relative overflow-hidden rounded-2xl p-1.5 text-left ring-2 active:scale-[.97]", on ? "ring-[var(--m-accent)]" : "ring-transparent")}>
                  <div className="h-14 overflow-hidden rounded-xl" style={{ background: th.colors.chat }}>
                    <div className="h-4 w-full" style={{ background: th.colors.side }} />
                    <div className="mx-2 mt-2 flex items-center gap-1">
                      <span className="size-3 rounded-full" style={{ background: th.colors.accent }} />
                      <span className="h-2 flex-1 rounded-full" style={{ background: th.colors.hover }} />
                    </div>
                    <div className="mx-2 mt-1.5 h-2 w-2/3 rounded-full" style={{ background: th.colors.line }} />
                  </div>
                  <div className="mt-1 truncate px-0.5 text-[11px] leading-tight font-semibold">{th.name}</div>
                  {on && (
                    <span className="absolute top-2.5 right-2.5 grid size-5 place-items-center rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)]">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Section>

        <Section title={t("Map")}>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => set({ style: null })} className={cn("rounded-full px-4 py-2 text-sm font-semibold", prefs.style === null ? "bg-[var(--m-accent)] text-[var(--m-on-accent)]" : "bg-[var(--m-card)]")}>
              {t("Match theme")}
            </button>
            {STYLES.map((s) => (
              <button key={s} type="button" onClick={() => set({ style: s })} className={cn("rounded-full px-4 py-2 text-sm font-semibold", prefs.style === s ? "bg-[var(--m-accent)] text-[var(--m-on-accent)]" : "bg-[var(--m-card)]")}>
                {WUMP_STYLE_LABEL[s]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--m-sub)]">
            {t("Showing {style} · {tiles}", { style: WUMP_STYLE_LABEL[effectiveStyle], tiles: WUMP_HD ? t("HD tiles") : t("OpenStreetMap tiles") })}
          </p>
        </Section>

        <Section title={t("Vehicle")}>
          <div className="grid grid-cols-4 gap-2">
            {VEHICLES.map((v) => {
              const on = prefs.vehicle.id === v.id;
              return (
                <button key={v.id} type="button" onClick={() => set({ vehicle: { ...prefs.vehicle, id: v.id as VehicleId } })} aria-pressed={on} className={cn("grid place-items-center rounded-2xl bg-[var(--m-card)] py-2 ring-2 active:scale-[.97]", on ? "ring-[var(--m-accent)]" : "ring-transparent")}>
                  <span className="grid h-[72px] place-items-center" dangerouslySetInnerHTML={{ __html: vehicleHtml(v.id, prefs.vehicle.color, 0.95).replace("transition:transform .35s linear;", "") }} />
                  <span className="mt-1 text-[11px] font-semibold">{v.label}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            {VEHICLE_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => set({ vehicle: { ...prefs.vehicle, color: c } })} aria-label={t("Colour {c}", { c })} aria-pressed={prefs.vehicle.color === c} className={cn("size-8 rounded-full ring-2 ring-offset-2 ring-offset-transparent active:scale-95", prefs.vehicle.color === c ? "ring-[var(--m-accent)]" : "ring-white/20")} style={{ background: c }} />
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--m-sub)]">{t("The taxi is always yellow.")}</p>
        </Section>

        <Section title={t("My car")}>
          <CarFields powertrain={prefs.powertrain} ev={prefs.ev} bias={prefs.routeBias} onPowertrain={(powertrain) => set({ powertrain })} onEv={(ev) => set({ ev })} onBias={(routeBias) => set({ routeBias })} />
        </Section>

        <Section title={t("Friends")}>
          <Row label={t("Show friends nearby")}>
            <Toggle on={prefs.friends} onClick={() => set({ friends: !prefs.friends })} />
          </Row>
          <Row label={t("Show me to friends")}>
            <Toggle on={prefs.shareLocation} onClick={() => (signedIn ? set({ shareLocation: !prefs.shareLocation }) : onSignIn())} />
          </Row>
          <p className="text-xs text-[var(--m-sub)]">
            {signedIn ? t("Friends see you only if you share too, and only the people you allowed in Wump privacy.") : t("Sign in with your Nexus account to see friends and share your own location.")}
          </p>
        </Section>

        <Section title={t("My house")}>
          {home ? (
            <div className="flex items-center gap-3 rounded-2xl bg-[var(--m-card)] p-3.5">
              <span className="text-2xl">🏠</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-bold">{home.name}</div>
                <div className="text-[11px] text-[var(--m-sub)] tabular-nums">{home.lat.toFixed(4)}, {home.lng.toFixed(4)}</div>
              </div>
              <button type="button" onClick={onClearHome} className="rounded-full bg-black/20 px-3 py-1.5 text-xs font-semibold">{t("Remove")}</button>
            </div>
          ) : (
            <p className="text-sm text-[var(--m-sub)]">{t("Tap any place on the map and choose “Set as my house”, or use the button below while you are at home.")}</p>
          )}
          <button type="button" onClick={onSetHomeHere} className="mt-2.5 w-full rounded-full bg-[var(--m-card)] py-3 text-sm font-bold active:scale-[.98]">
            {t("Use my current location as my house")}
          </button>
          <a href="/pet" className="mt-2.5 block w-full rounded-full bg-[var(--m-card)] py-3 text-center text-sm font-bold active:scale-[.98]">
            {t("🐾 Adopt a pet to wait at your house")}
          </a>
        </Section>

        <Section title={t("Navigation")}>
          <Row label={t("Voice guidance")}>
            <Toggle on={prefs.voice} onClick={() => set({ voice: !prefs.voice })} />
          </Row>
          <Row label={t("Map while driving")}>
            <div className="flex w-52 gap-1 rounded-2xl bg-[var(--m-card)] p-1">
              <button type="button" onClick={() => set({ headingUp: true })} className={cn(seg, prefs.headingUp && "bg-[var(--m-accent)] text-[var(--m-on-accent)]")}>{t("Heading up")}</button>
              <button type="button" onClick={() => set({ headingUp: false })} className={cn(seg, !prefs.headingUp && "bg-[var(--m-accent)] text-[var(--m-on-accent)]")}>{t("North up")}</button>
            </div>
          </Row>
          <Row label={t("Units")}>
            <div className="flex w-36 gap-1 rounded-2xl bg-[var(--m-card)] p-1">
              <button type="button" onClick={() => set({ units: "km" })} className={cn(seg, prefs.units === "km" && "bg-[var(--m-accent)] text-[var(--m-on-accent)]")}>km</button>
              <button type="button" onClick={() => set({ units: "mi" })} className={cn(seg, prefs.units === "mi" && "bg-[var(--m-accent)] text-[var(--m-on-accent)]")}>mi</button>
            </div>
          </Row>
        </Section>

        <Section title={t("Language")}>
          <LanguagePicker />
        </Section>

        <p className="px-5 pt-1 text-[11px] leading-relaxed text-[var(--m-faint)]">Map data © OpenStreetMap contributors. Tiles © OpenStreetMap / OpenFreeMap / MapTiler / Esri. Routes by OSRM / OpenRouteService.</p>
      </div>
    </div>
  );
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className={cn("relative h-8 w-14 shrink-0 rounded-full transition-colors", on ? "bg-[#34c759]" : "bg-[var(--m-card)]")}>
      <span className={cn("absolute top-1 left-1 size-6 rounded-full bg-white shadow transition-transform", on && "translate-x-6")} />
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="px-5 pb-5">
      <h3 className="mb-2.5 text-xs font-bold tracking-wider text-[var(--m-sub)] uppercase">{title}</h3>
      {children}
    </section>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-[15px] font-semibold">{label}</span>
      {children}
    </div>
  );
}
