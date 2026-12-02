import type { Metadata } from "next";
import Link from "next/link";
import { PROJECT_LINKS, PROJECT_VERSION, linksFor } from "@/lib/projectCatalog";

export const metadata: Metadata = {
  title: "Nexus Project",
  description: "Nexus Project 1.19.0: account tools, a daily health check, and the pages that open them.",
  alternates: { canonical: "/project" },
};

export default function Page() {
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <div>
          <p className="text-xs font-bold tracking-wide text-[#5eead4] uppercase">Version {PROJECT_VERSION}</p>
          <h1 className="mt-2 text-4xl font-black">Nexus Project</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/70">
            This update adds a desk for account tools, tables that keep those tools on your Nexus account, and a daily health check on Vercel. Each tool opens on its own page.
          </p>
        </div>
        {(["Nexus", "Supabase", "Vercel"] as const).map((area) => (
          <section key={area} className="flex flex-col gap-3">
            <h2 className="text-sm font-black tracking-wide text-white/50 uppercase">{area}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {linksFor(area).map((item) => (
                <Link key={item.href} href={item.href} className="rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
                  <div className="font-bold">{item.title}</div>
                  <p className="mt-1 text-sm text-white/60">{item.body}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
