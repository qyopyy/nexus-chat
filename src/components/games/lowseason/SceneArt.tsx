"use client";

/**
 * Low Season scene art — original layered SVG illustrations drawn in code.
 * Silhouette-and-gradient house style: dusk skies, harbour shapes, warm
 * window light. No external assets, nothing traced from any other work.
 */

function Sky({ id, top, mid, low }: { id: string; top: string; mid: string; low: string }) {
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={top} />
          <stop offset="55%" stopColor={mid} />
          <stop offset="100%" stopColor={low} />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill={`url(#${id})`} />
    </>
  );
}

function Stars({ n = 40, seed = 7 }: { n?: number; seed?: number }) {
  const pts = Array.from({ length: n }, (_, i) => {
    const x = ((i * 373 + seed * 91) % 1600) + 10;
    const y = ((i * 197 + seed * 57) % 380) + 10;
    const r = (i % 3) * 0.7 + 0.8;
    return <circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={0.25 + (i % 4) * 0.15} />;
  });
  return <g>{pts}</g>;
}

function Lake({ y = 700, tone = "#16283f" }: { y?: number; tone?: string }) {
  return (
    <g>
      <rect x="0" y={y} width="1600" height={900 - y} fill={tone} />
      {Array.from({ length: 26 }, (_, i) => (
        <rect key={i} x={((i * 211) % 1500) + 20} y={y + 14 + ((i * 67) % 150)} width={40 + (i % 5) * 22} height="3" rx="1.5" fill="#e8b34b" opacity={0.10 + (i % 3) * 0.06} />
      ))}
    </g>
  );
}

function Lighthouse({ x = 1330, y = 300, beam = true }: { x?: number; y?: number; beam?: boolean }) {
  return (
    <g>
      <path d={`M${x - 90} ${y + 190} L${x} ${y + 120} L${x + 110} ${y + 190} Z`} fill="#0a1420" />
      <rect x={x - 16} y={y} width="34" height="130" fill="#101c2c" />
      <rect x={x - 16} y={y + 26} width="34" height="14" fill="#274b63" />
      <rect x={x - 16} y={y + 62} width="34" height="14" fill="#274b63" />
      <rect x={x - 22} y={y - 16} width="46" height="18" rx="3" fill="#0a1420" />
      <circle cx={x + 1} cy={y - 26} r="9" fill="#ffd98a" />
      {beam && <polygon points={`${x + 4},${y - 28} ${x - 420},${y - 90} ${x - 400},${y + 6}`} fill="#ffe9b0" opacity="0.10" />}
    </g>
  );
}

const ART: Record<string, React.ReactNode> = {
  recordshop: (
    <>
      <Sky id="ls-shop" top="#1b1030" mid="#3a1d4d" low="#7a3b4f" />
      <Stars n={18} seed={3} />
      <rect x="0" y="560" width="1600" height="340" fill="#120a1c" />
      {/* shopfronts */}
      <g fill="#1d1130">
        <rect x="60" y="330" width="380" height="240" />
        <rect x="480" y="290" width="300" height="280" />
        <rect x="1120" y="310" width="420" height="260" />
      </g>
      {/* the record shop, lit warm */}
      <g>
        <rect x="820" y="350" width="270" height="220" fill="#241536" />
        <rect x="845" y="395" width="220" height="120" fill="#ffb84d" opacity="0.9" />
        <rect x="845" y="395" width="220" height="120" fill="none" stroke="#0f0a18" strokeWidth="8" />
        <line x1="955" y1="395" x2="955" y2="515" stroke="#0f0a18" strokeWidth="6" />
        {/* vinyl circles in the window */}
        <circle cx="905" cy="455" r="26" fill="#171021" />
        <circle cx="905" cy="455" r="8" fill="#ff5d7a" />
        <circle cx="1005" cy="455" r="26" fill="#171021" />
        <circle cx="1005" cy="455" r="8" fill="#57c7ff" />
        <rect x="845" y="352" width="220" height="30" fill="#ff5d7a" opacity="0.85" />
      </g>
      <g fill="#ffd98a" opacity="0.75">
        <rect x="110" y="380" width="46" height="60" />
        <rect x="520" y="340" width="40" height="54" />
        <rect x="1180" y="360" width="44" height="58" />
        <rect x="1420" y="370" width="38" height="52" />
      </g>
      {/* street lamps */}
      {[240, 700, 1250].map((x) => (
        <g key={x}>
          <rect x={x} y="470" width="6" height="130" fill="#0a0614" />
          <circle cx={x + 3} cy="462" r="10" fill="#ffd98a" />
          <circle cx={x + 3} cy="462" r="26" fill="#ffd98a" opacity="0.18" />
        </g>
      ))}
      <rect x="0" y="600" width="1600" height="300" fill="#0a0614" />
    </>
  ),
  street: (
    <>
      <Sky id="ls-street" top="#141c3f" mid="#43305e" low="#c96f4a" />
      <Stars n={30} seed={11} />
      <circle cx="1380" cy="130" r="46" fill="#f4ead2" opacity="0.9" />
      <circle cx="1380" cy="130" r="80" fill="#f4ead2" opacity="0.12" />
      {/* ferris wheel silhouette */}
      <g stroke="#0d1226" strokeWidth="7" fill="none" opacity="0.95">
        <circle cx="330" cy="330" r="215" />
        <line x1="330" y1="330" x2="180" y2="620" />
        <line x1="330" y1="330" x2="480" y2="620" />
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          const x = 330 + Math.cos(a) * 215;
          const y = 330 + Math.sin(a) * 215;
          return <line key={i} x1="330" y1="330" x2={x} y2={y} />;
        })}
      </g>
      <g fill="#0d1226">
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4 + 0.2;
          return <rect key={i} x={330 + Math.cos(a) * 215 - 17} y={330 + Math.sin(a) * 215 - 8} width="34" height="22" rx="5" />;
        })}
      </g>
      {/* fairground stalls + town */}
      <g fill="#131a33">
        <rect x="620" y="470" width="200" height="130" />
        <rect x="850" y="440" width="150" height="160" />
        <rect x="1030" y="480" width="230" height="120" />
        <rect x="1290" y="450" width="180" height="150" />
      </g>
      <g fill="#ffca7a" opacity="0.8">
        <rect x="660" y="505" width="30" height="36" />
        <rect x="890" y="480" width="26" height="34" />
        <rect x="1080" y="515" width="30" height="36" />
        <rect x="1330" y="490" width="28" height="34" />
      </g>
      {/* string lights across the street */}
      <path d="M620 470 Q 950 545 1290 450" stroke="#ffca7a" strokeWidth="2.5" fill="none" opacity="0.7" />
      {Array.from({ length: 11 }, (_, i) => {
        const t = i / 10;
        const x = 620 + t * 670;
        const y = 470 + Math.sin(t * Math.PI) * 52 - t * 20;
        return <circle key={i} cx={x} cy={y} r="5" fill={i % 3 ? "#ffd98a" : "#ff8a7a"} opacity="0.95" />;
      })}
      <Lake y={640} tone="#101d31" />
      <rect x="0" y="600" width="1600" height="44" fill="#0a0f22" />
    </>
  ),
  gate: (
    <>
      <Sky id="ls-gate" top="#101a38" mid="#2c2a55" low="#8a5570" />
      <Stars n={36} seed={5} />
      {/* pavilion silhouette */}
      <g fill="#0c1226">
        <rect x="380" y="380" width="840" height="300" />
        <path d="M340 380 L800 250 L1260 380 Z" />
        <rect x="760" y="180" width="80" height="90" />
        <circle cx="800" cy="165" r="26" />
        <rect x="430" y="430" width="90" height="130" />
        <rect x="570" y="430" width="90" height="130" />
        <rect x="940" y="430" width="90" height="130" />
        <rect x="1090" y="430" width="90" height="130" />
      </g>
      <g fill="#ffca7a" opacity="0.55">
        <rect x="445" y="445" width="60" height="90" />
        <rect x="585" y="445" width="60" height="90" />
        <rect x="955" y="445" width="60" height="90" />
        <rect x="1105" y="445" width="60" height="90" />
      </g>
      <Lighthouse x={130} y={330} beam={false} />
      <Lake y={680} tone="#0d1830" />
      {/* fence */}
      <g stroke="#05070f" strokeWidth="10">
        {Array.from({ length: 21 }, (_, i) => (
          <line key={i} x1={i * 80 + 8} y1="660" x2={i * 80 + 8} y2="900" />
        ))}
        <line x1="0" y1="700" x2="1600" y2="700" />
        <line x1="0" y1="800" x2="1600" y2="800" />
      </g>
      {/* padlock post */}
      <rect x="776" y="690" width="48" height="90" rx="8" fill="#05070f" />
      <circle cx="800" cy="676" r="20" fill="none" stroke="#05070f" strokeWidth="10" />
    </>
  ),
  pavilion: (
    <>
      <rect width="1600" height="900" fill="#160f22" />
      <defs>
        <radialGradient id="ls-pav-glow" cx="0.5" cy="0.42" r="0.75">
          <stop offset="0%" stopColor="#4a2c50" />
          <stop offset="60%" stopColor="#241631" />
          <stop offset="100%" stopColor="#100a1a" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#ls-pav-glow)" />
      {/* beams */}
      <g stroke="#0a0614" strokeWidth="16">
        <line x1="120" y1="0" x2="330" y2="900" />
        <line x1="1480" y1="0" x2="1270" y2="900" />
        <line x1="0" y1="130" x2="1600" y2="130" />
      </g>
      {/* dance floor */}
      <polygon points="380,900 1220,900 1060,640 540,640" fill="#1d1229" />
      <g stroke="#31204a" strokeWidth="3">
        <line x1="540" y1="640" x2="380" y2="900" />
        <line x1="700" y1="640" x2="640" y2="900" />
        <line x1="900" y1="640" x2="960" y2="900" />
        <line x1="1060" y1="640" x2="1220" y2="900" />
        <line x1="480" y1="730" x2="1120" y2="730" />
        <line x1="430" y1="810" x2="1170" y2="810" />
      </g>
      {/* string lights */}
      {[0, 1, 2].map((row) => (
        <g key={row}>
          <path d={`M${90 + row * 30} ${180 + row * 120} Q 800 ${330 + row * 110} ${1510 - row * 30} ${180 + row * 120}`} stroke="#3a2a1a" strokeWidth="3" fill="none" />
          {Array.from({ length: 13 }, (_, i) => {
            const t = i / 12;
            const x = (90 + row * 30) + t * (1420 - row * 60);
            const y = 180 + row * 120 + Math.sin(t * Math.PI) * (140 - row * 12);
            const colors = ["#ffd98a", "#ff8a7a", "#9ad1ff", "#b6ffb0"];
            return <circle key={i} cx={x} cy={y} r="7" fill={colors[(i + row) % 4]} opacity="0.95" />;
          })}
        </g>
      ))}
      {/* tall windows with lake light */}
      <g fill="#2c4a6b" opacity="0.8">
        <rect x="180" y="240" width="90" height="300" rx="40" />
        <rect x="1330" y="240" width="90" height="300" rx="40" />
      </g>
    </>
  ),
  jukebox: (
    <>
      <rect width="1600" height="900" fill="#120a18" />
      <defs>
        <radialGradient id="ls-juke" cx="0.5" cy="0.55" r="0.62">
          <stop offset="0%" stopColor="#57284a" />
          <stop offset="55%" stopColor="#2a1430" />
          <stop offset="100%" stopColor="#0d0614" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#ls-juke)" />
      {/* the jukebox */}
      <g>
        <path d="M560 880 L560 420 Q560 190 800 190 Q1040 190 1040 420 L1040 880 Z" fill="#1c0f26" />
        <path d="M600 880 L600 430 Q600 235 800 235 Q1000 235 1000 430 L1000 880 Z" fill="#ff5d7a" opacity="0.28" />
        <path d="M640 880 L640 450 Q640 290 800 290 Q960 290 960 450 L960 880 Z" fill="#ffd98a" opacity="0.92" />
        <circle cx="800" cy="560" r="120" fill="#171021" />
        <circle cx="800" cy="560" r="46" fill="#ff5d7a" />
        <circle cx="800" cy="560" r="10" fill="#0d0614" />
        <g fill="#171021">
          {Array.from({ length: 7 }, (_, i) => (
            <rect key={i} x={672 + i * 38} y="730" width="18" height="90" rx="6" />
          ))}
        </g>
        <g fill="#9ad1ff">
          {Array.from({ length: 5 }, (_, i) => (
            <circle key={i} cx={690 + i * 55} cy="392" r="9" opacity="0.9" />
          ))}
        </g>
        <rect x="700" y="330" width="200" height="26" rx="13" fill="#171021" opacity="0.85" />
      </g>
      {/* floorboards */}
      <g stroke="#08040e" strokeWidth="6" opacity="0.8">
        <line x1="0" y1="880" x2="1600" y2="880" />
        <line x1="200" y1="900" x2="560" y2="880" />
        <line x1="1400" y1="900" x2="1040" y2="880" />
      </g>
      {/* dust motes */}
      {Array.from({ length: 22 }, (_, i) => (
        <circle key={i} cx={((i * 137) % 1500) + 40} cy={((i * 89) % 700) + 60} r={1.6 + (i % 3)} fill="#ffe9b0" opacity={0.14 + (i % 4) * 0.05} />
      ))}
    </>
  ),
  roof: (
    <>
      <Sky id="ls-roof" top="#0b1230" mid="#26355e" low="#7a5570" />
      <Stars n={70} seed={13} />
      <circle cx="240" cy="120" r="40" fill="#f4ead2" opacity="0.95" />
      <circle cx="240" cy="120" r="72" fill="#f4ead2" opacity="0.10" />
      <Lighthouse x={1420} y={250} />
      {/* town rooftops */}
      <g fill="#0a1020">
        <path d="M0 640 L140 560 L300 640 L430 575 L610 640 L760 585 L930 640 L1090 570 L1260 640 L1400 590 L1600 645 L1600 900 L0 900 Z" />
      </g>
      <g fill="#ffca7a">
        {Array.from({ length: 30 }, (_, i) => (
          <rect key={i} x={((i * 173) % 1540) + 20} y={650 + ((i * 41) % 90)} width="13" height="17" opacity={0.35 + (i % 4) * 0.16} />
        ))}
      </g>
      <Lake y={770} tone="#0d1830" />
      {/* pavilion roof foreground */}
      <polygon points="0,900 0,800 1600,735 1600,900" fill="#070b16" />
      <g stroke="#131c33" strokeWidth="4">
        <line x1="0" y1="838" x2="1600" y2="772" />
        <line x1="0" y1="872" x2="1600" y2="806" />
      </g>
      {/* chimney + vent silhouettes */}
      <rect x="1180" y="660" width="54" height="90" fill="#070b16" />
      <rect x="330" y="712" width="90" height="46" rx="8" fill="#070b16" />
    </>
  ),
  dawn: (
    <>
      <Sky id="ls-dawn" top="#3a4a7a" mid="#c97a6a" low="#f2b879" />
      <circle cx="800" cy="690" r="70" fill="#ffe3ae" opacity="0.95" />
      <circle cx="800" cy="690" r="150" fill="#ffe3ae" opacity="0.18" />
      <Lighthouse x={1420} y={300} beam={false} />
      <g fill="#131a30">
        <path d="M0 660 L200 600 L420 660 L640 610 L880 660 L1120 605 L1360 660 L1600 620 L1600 900 L0 900 Z" />
      </g>
      <Lake y={700} tone="#27354f" />
      {/* pavilion roofline small in the distance */}
      <g fill="#0d1425">
        <rect x="90" y="560" width="300" height="110" />
        <path d="M70 560 L240 490 L410 560 Z" />
      </g>
      <g fill="#ffd98a" opacity="0.9">
        <rect x="130" y="590" width="34" height="46" />
        <rect x="200" y="590" width="34" height="46" />
        <rect x="270" y="590" width="34" height="46" />
      </g>
    </>
  ),
};

export default function SceneArt({ art }: { art: string }) {
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {ART[art] ?? ART.street}
    </svg>
  );
}
