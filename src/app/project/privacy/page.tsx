import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "What is stored",
  description: "Which Nexus Project tables a signed-in person can read.",
  alternates: { canonical: "/project/privacy" },
};

export default function Page() {
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">What is stored</h1>
        
        <ul className="flex flex-col gap-3 text-sm leading-relaxed text-white/75">
          <li className="rounded-2xl bg-white/5 px-4 py-3">Account prefs, bookmarks, saved replies, labels, read later, mutes, link reports, and the audit log can be read and changed only by the person who owns the row.</li>
          <li className="rounded-2xl bg-white/5 px-4 py-3">A custom status can be read by any signed-in person. Only the owner can change it.</li>
          <li className="rounded-2xl bg-white/5 px-4 py-3">Bookmarks, labels, read later, and mutes also require that you are in the conversation.</li>
          <li className="rounded-2xl bg-white/5 px-4 py-3">The device name, setup ticks, and the JSON export stay in this browser.</li>
        </ul>

      </div>
    </main>
  );
}
