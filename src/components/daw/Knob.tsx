"use client";

// 999 Studio — hardware-style controls: rotary knob, vertical fader,
// switch and segmented control. All pointer-driven (mouse, pen, touch),
// keyboard accessible, and free of any audio knowledge.

import { useRef } from "react";
import { clamp } from "@/lib/daw";

interface KnobProps {
  value: number;
  min?: number;
  max?: number;
  /** value restored on double-click / double-tap */
  reset?: number;
  label: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  size?: number;
  /** centre-zero controls (pan, EQ) draw their arc from 12 o'clock */
  bipolar?: boolean;
  disabled?: boolean;
}

const ARC_START = -135;
const ARC_SWEEP = 270;

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  if (b - a < 0.5) return "";
  const [x1, y1] = polar(cx, cy, r, a);
  const [x2, y2] = polar(cx, cy, r, b);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function Knob({ value, min = 0, max = 1, reset, label, format, onChange, size = 46, bipolar, disabled }: KnobProps) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const lastTap = useRef(0);
  const span = max - min || 1;
  const t = clamp((value - min) / span, 0, 1);
  const angle = ARC_START + t * ARC_SWEEP;
  const c = size / 2;
  const r = c - 4;
  const [px, py] = polar(c, c, r - 7, angle);
  const zero = bipolar ? ARC_START + ((0 - min) / span) * ARC_SWEEP : ARC_START;

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    const now = e.timeStamp;
    if (reset !== undefined && now - lastTap.current < 320) {
      onChange(reset);
      lastTap.current = 0;
      return;
    }
    lastTap.current = now;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, v: value };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const fine = e.shiftKey ? 0.25 : 1;
    const dv = ((drag.current.y - e.clientY) / 150) * span * fine;
    onChange(clamp(drag.current.v + dv, min, max));
  };
  const end = () => {
    drag.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const step = span / (e.shiftKey ? 100 : 20);
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      onChange(clamp(value + step, min, max));
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      onChange(clamp(value - step, min, max));
    }
  };

  return (
    <div className={`dw-knob${disabled ? " is-off" : ""}`} style={{ width: Math.max(size + 10, 54) }}>
      <div
        className="dw-knob-dial"
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={onKeyDown}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(value * 100) / 100}
        aria-valuetext={format ? format(value) : undefined}
        aria-disabled={disabled}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <path className="dw-knob-track" d={arcPath(c, c, r, ARC_START, ARC_START + ARC_SWEEP)} />
          <path className="dw-knob-value" d={arcPath(c, c, r, zero, angle)} />
          <circle className="dw-knob-cap" cx={c} cy={c} r={r - 5} />
          <circle className="dw-knob-dot" cx={px} cy={py} r={2.2} />
        </svg>
      </div>
      <div className="dw-knob-label">{label}</div>
      <div className="dw-knob-read">{format ? format(value) : Math.round(t * 100)}</div>
    </div>
  );
}

interface FaderProps {
  value: number; // 0..1
  onChange: (v: number) => void;
  height?: number;
  label?: string;
  reset?: number;
}

export function Fader({ value, onChange, height = 120, label = "Volume", reset }: FaderProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const lastTap = useRef(0);

  const setFromEvent = (clientY: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const pad = 9;
    onChange(clamp(1 - (clientY - rect.top - pad) / (rect.height - pad * 2), 0, 1));
  };

  return (
    <div
      ref={railRef}
      className="dw-fader"
      style={{ height }}
      onPointerDown={(e) => {
        if (reset !== undefined && e.timeStamp - lastTap.current < 320) {
          onChange(reset);
          lastTap.current = 0;
          return;
        }
        lastTap.current = e.timeStamp;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        dragging.current = true;
        setFromEvent(e.clientY);
      }}
      onPointerMove={(e) => {
        if (dragging.current) setFromEvent(e.clientY);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") {
          e.preventDefault();
          onChange(clamp(value + 0.02, 0, 1));
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          onChange(clamp(value - 0.02, 0, 1));
        }
      }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div className="dw-fader-slot" />
      <div className="dw-fader-unity" />
      <div className="dw-fader-cap" style={{ bottom: `calc(${value} * (100% - 18px))` }} />
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" className={`dw-switch${on ? " is-on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span className="dw-switch-thumb" />
    </button>
  );
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="dw-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={`dw-seg-opt${value === o.id ? " is-on" : ""}`} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** −/value/+ stepper for small integer settings (bars, octave, semitones). */
export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
}) {
  return (
    <div className="dw-stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(clamp(value - step, min, max))} disabled={value <= min} aria-label={`${label} down`}>
        −
      </button>
      <span className="dw-stepper-val">{format ? format(value) : value}</span>
      <button type="button" onClick={() => onChange(clamp(value + step, min, max))} disabled={value >= max} aria-label={`${label} up`}>
        +
      </button>
    </div>
  );
}
