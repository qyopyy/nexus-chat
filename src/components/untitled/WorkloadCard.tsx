"use client";

// Cutroom — the two planning notes under the list of cuts: the workload and the cue sheet.
// Both are plain text made from the cuts; Copy puts that text on the clipboard and says so.

import { ClipboardList } from "lucide-react";
import { workload, workloadText } from "@/lib/untitledWorkload";
import { cueSheet } from "@/lib/roundDesk";
import { Btn, copyOut } from "./CutUi";

type Cut = { title: string; track_count: number; listen_count: number; visibility: string; updated_at: string };

function PlanCard({ title, text, copied, testId }: { title: string; text: string; copied: string; testId: string }) {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-sm" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[#c4a574]">{title}</h2>
        <Btn variant="ghost" icon={<ClipboardList className="size-3.5" />} onClick={() => void copyOut(text, copied)} aria-label={`Copy the ${title.toLowerCase()}`}>
          Copy
        </Btn>
      </div>
      <pre className="mt-1 font-sans whitespace-pre-wrap text-[#cfc8ba]">{text}</pre>
    </section>
  );
}

export default function WorkloadCard({ projects }: { projects: Cut[] }) {
  if (!projects.length) return null;
  const report = workload(projects.map((p) => ({ title: p.title, trackCount: p.track_count, listenCount: p.listen_count, visibility: p.visibility, updatedAt: p.updated_at })));
  const cues = cueSheet(projects.map((p) => ({ title: p.title, trackCount: p.track_count, updatedAt: p.updated_at, visibility: p.visibility })));
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-cut-plan>
      <PlanCard title="Workload" text={workloadText(report)} copied="Workload copied" testId="cut-workload" />
      <PlanCard title="Cue sheet" text={cues} copied="Cue sheet copied" testId="cut-cuesheet" />
    </div>
  );
}
