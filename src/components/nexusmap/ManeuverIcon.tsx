import type { ManeuverKind } from "@/lib/navCore";

const ANGLE: Partial<Record<ManeuverKind, number>> = { left: -90, right: 90, "slight-left": -45, "slight-right": 45, "sharp-left": -135, "sharp-right": 135 };

/** Bold turn arrow for an instruction, drawn on a 64x64 box in the current text colour. */
export default function ManeuverIcon({ kind, size = 48, className }: { kind: ManeuverKind; size?: number; className?: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  let body: React.ReactNode;
  if (kind === "arrive") {
    body = (
      <>
        <path d="M32 8C22 8 16 16 16 24c0 12 16 32 16 32s16-20 16-32C48 16 42 8 32 8Z" {...common} fill="currentColor" strokeWidth={4} />
        <circle cx="32" cy="24" r="6" fill="var(--m-banner, #0b1b3a)" />
      </>
    );
  } else if (kind === "uturn") {
    body = (
      <>
        <path d="M20 56V28a12 12 0 0 1 24 0v18" {...common} />
        <path d="M35 38l9 10 9-10" {...common} />
      </>
    );
  } else if (kind === "roundabout") {
    body = (
      <>
        <circle cx="32" cy="38" r="11" {...common} strokeWidth={5} />
        <path d="M32 57v-8" {...common} />
        <path d="M32 27V9M23 18l9-9 9 9" {...common} />
      </>
    );
  } else {
    const a = ANGLE[kind] ?? 0;
    body = (
      <>
        <path d="M32 58V38" {...common} />
        <g transform={`rotate(${a} 32 38)`}>
          <path d="M32 38V10" {...common} />
          <path d="M19 23l13-13 13 13" {...common} />
        </g>
      </>
    );
  }
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      {body}
    </svg>
  );
}
