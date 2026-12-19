"use client";

import { useState } from "react";
import { answerAssist, assistBrief, autopilotLine, type TeslaVehicle } from "@/lib/teslaFleet";

const ASKS = [
  { id: "autopilot", label: "Autopilot", question: "What Autopilot does this car have?" },
  { id: "charge", label: "Charge", question: "Should I charge?" },
  { id: "range", label: "Range", question: "How far can it go?" },
  { id: "software", label: "Software", question: "What software is on the car?" },
] as const;

/** Passenger assist. It answers from the reading already on screen and cannot command the car. */
export default function TeslaAssist({ car }: { car: TeslaVehicle }) {
  const brief = assistBrief(car);
  const headline = autopilotLine(car);
  const [answer, setAnswer] = useState("");
  const [asked, setAsked] = useState("");
  const [shownId, setShownId] = useState(car.id);
  if (shownId !== car.id) {
    setShownId(car.id);
    setAnswer("");
    setAsked("");
  }

  async function ask(question: string) {
    const local = answerAssist(car, question);
    setAsked(question);
    setAnswer(local);
    try {
      const res = await fetch("/api/tesla/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, note: local }),
      });
      const body = (await res.json()) as { text?: string };
      if (res.ok && body.text) setAnswer(body.text);
    } catch {
      /* the reading's own answer stays */
    }
  }

  return (
    <section className="rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
      <h2 className="text-2xl font-black">{headline || "Assist"}</h2>
      <p className="mt-1 text-base text-white/60">Answers from this reading. It cannot drive the car or turn Autopilot on.</p>
      {brief.length ? (
        <ul className="mt-4 space-y-2">
          {brief.map((line) => (
            <li key={line} className="text-lg font-semibold">{line}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-lg text-white/70">Autopilot and battery details show up when the car reports them.</p>
      )}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {ASKS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={asked === item.question}
            onClick={() => void ask(item.question)}
            className={`min-h-14 shrink-0 rounded-full px-5 text-lg font-bold ${asked === item.question ? "bg-white text-black" : "bg-white/10"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {answer ? <p className="mt-4 text-xl font-semibold leading-snug">{answer}</p> : null}
    </section>
  );
}
