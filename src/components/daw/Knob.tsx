"use client";

// 999 Studio rotary knob + vertical fader — pointer-drag controls.

import { useRef } from "react";
import { clamp } from "@/lib/daw";

interface KnobProps {
  value: number; // min..max
  min?: number;
  max?: number;
  label: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  size?: number;
}

export function Knob({ value, min = 0, max = 1, label, format, onChange, size = 56 }: KnobProps) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const t = (value - min) / (max - min || 1);
  const angle = -135 + t * 270;

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, v: value };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const dv = ((drag.current.y - e.clientY) / 140) * (max - min);
    onChange(clamp(drag.current.v + dv, min, max));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  return (
    <div className="daw-knob-wrap" style={{ width: size + 12 }}>
      <div
        className="daw-knob"
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(value * 100) / 100}
      >
        <div className="daw-knob-pointer" style={{ transform: `rotate(${angle}deg)` }} />
      </div>
      <div className="daw-knob-label">{label}</div>
      <div className="daw-knob-value">{format ? format(value) : Math.round(t * 100)}</div>
    </div>
  );
}

interface FaderProps {
  value: number; // 0..1
  onChange: (v: number) => void;
  height?: number;
}

export function Fader({ value, onChange, height = 110 }: FaderProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const setFromEvent = (clientY: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const t = 1 - (clientY - rect.top) / rect.height;
    onChange(clamp(t, 0, 1));
  };

  return (
    <div
      ref={railRef}
      className="daw-fader"
      style={{ height }}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        dragging.current = true;
        setFromEvent(e.clientY);
      }}
      onPointerMove={(e) => {
        if (dragging.current) setFromEvent(e.clientY);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      role="slider"
      aria-label="Volume"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div className="daw-fader-fill" style={{ height: `${value * 100}%` }} />
      <div className="daw-fader-thumb" style={{ bottom: `calc(${value * 100}% - 9px)` }} />
    </div>
  );
}
