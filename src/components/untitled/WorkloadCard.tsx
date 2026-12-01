"use client";

import { workload, workloadText } from "@/lib/untitledWorkload";

export default function WorkloadCard({ projects }: { projects: { title: string; track_count: number; listen_count: number; visibility: string; updated_at: string }[] }) {
  if (!projects.length) return null;
  const report = workload(projects.map((project) => ({
    title: project.title,
    trackCount: project.track_count,
    listenCount: project.listen_count,
    visibility: project.visibility,
    updatedAt: project.updated_at,
  })));
  const text = workloadText(report);
  return (
    <section className="mb-4 rounded-2xl border border-[#c4a574]/30 px-4 py-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[#c4a574]">Workload</h2>
        <button type="button" className="text-xs text-[#c4a574]" onClick={() => void navigator.clipboard?.writeText(text)}>Copy</button>
      </div>
      <pre className="mt-2 whitespace-pre-wrap font-sans text-[#cfc8ba]">{text}</pre>
    </section>
  );
}
