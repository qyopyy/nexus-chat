import type { Metadata } from "next";
import Link from "next/link";
import { DIGEST_LINES, nextDigest } from "@/lib/projectDigest";

export const metadata: Metadata = { title: "Digest", description: "When the Nexus Project health note runs.", alternates: { canonical: "/project/digest" } };

export default function Page() {
  const next = nextDigest();
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Digest</h1>
        <p className="text-sm text-white/70">The next daily check is {next}.</p>
        <ul className="flex flex-col gap-2 text-sm">
          {DIGEST_LINES.map((line) => <li key={line} className="rounded-2xl bg-white/5 px-4 py-3">{line}</li>)}
        </ul>
      </div>
    </main>
  );
}
