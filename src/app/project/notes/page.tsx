import type { Metadata } from "next";
import Link from "next/link";
import { PROJECT_NOTES } from "@/lib/projectNotes";

export const metadata: Metadata = {
  title: "Release notes",
  description: "What Nexus Project 1.19.0 includes.",
  alternates: { canonical: "/project/notes" },
};

export default function Page() {
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Release notes</h1>
        
        <ul className="flex flex-col gap-3">
          {PROJECT_NOTES.map((item) => (
            <li key={item.title} className="rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
              <div className="font-bold">{item.title}</div>
              <p className="mt-1 text-sm leading-relaxed text-white/70">{item.body}</p>
            </li>
          ))}
        </ul>

      </div>
    </main>
  );
}
