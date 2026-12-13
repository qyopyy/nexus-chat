import type { Metadata } from "next";
import { SITE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "EU Product Safety & Compliance",
  description: "Product safety information, labels and markings for Nexus apps in the European Union.",
  alternates: { canonical: "/compliance" },
};

const rows: [string, string][] = [
  ["Product", "Nexus and its companion apps (software only)"],
  ["Operator", "qyopy"],
  ["Contact for users and authorities", "owner@qyopy.hu (English, Hungarian)"],
  ["Physical labels and packaging", "Not applicable. Nexus is distributed digitally, with no hardware or packaging."],
  ["CE marking", "No CE marking is currently displayed for Nexus."],
];

export default function CompliancePage() {
  return (
    <main className="h-full overflow-y-auto bg-[#0b0c0f] text-white/90">
      <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="text-sm text-white/45">
          <a href={SITE.url} className="hover:text-white">Nexus</a>
          {" · "}EU compliance
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Product safety and compliance
        </h1>
        <p className="mt-2 text-sm text-white/50">Last updated: December 13, 2026</p>

        <div className="mt-10 space-y-8 text-[15px] leading-relaxed text-white/75">
          <section>
            <h2 className="text-lg font-semibold text-white">Product information</h2>
            <dl className="mt-3 divide-y divide-white/10 border-y border-white/10">
              {rows.map(([k, v]) => (
                <div key={k} className="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
                  <dt className="text-white/50">{k}</dt>
                  <dd className="sm:col-span-2">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Labels and markings</h2>
            <p>
              The EU Cyber Resilience Act (Regulation (EU) 2024/2847) introduces CE marking for
              products with digital elements, including software. Its main obligations apply from
              11 December 2027. We will update this page with any marking and declaration of
              conformity that applies to Nexus.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Safe use</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>Do not rely on Nexus to reach emergency services. In the EU, call 112.</li>
              <li>Do not use the app in a way that distracts you while driving.</li>
              <li>Share your live location only with people you trust.</li>
              <li>Keep the app updated to receive security fixes.</li>
              <li>Nexus is not directed to children under 13, or the minimum age in your country.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Report a problem</h2>
            <p>
              Report safety problems, security vulnerabilities or illegal content to{" "}
              <a className="text-white underline underline-offset-2" href="mailto:owner@qyopy.hu">owner@qyopy.hu</a>
              {" "}or through our{" "}
              <a className="text-white underline underline-offset-2" href="/contact">contact page</a>.
              See also our{" "}
              <a className="text-white underline underline-offset-2" href="/privacy">Privacy Policy</a>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
