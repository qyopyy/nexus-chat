"use client";

import { ArrowRight, Download, MessageCircle } from "lucide-react";
import SiteFrame from "./SiteFrame";
import LiveStats from "./LiveStats";
import Reveal from "./Reveal";
import { FEATURES } from "./features";
import ArtistGrid from "./ArtistGrid";

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function HeroPanel() {
  const rows = [
    ["Messages", "Direct chats, groups, and servers"],
    ["Calls", "Voice, video, and screen share"],
    ["Files", "Drive, Drop, and shared links"],
  ];
  return (
    <div className="mx-auto w-full max-w-sm rounded-2xl border border-white/10 bg-white/[.04] p-5">
      <div className="mb-4 flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/5">
          <MessageCircle className="size-5" />
        </div>
        <div>
          <div className="text-sm font-semibold">Nexus workspace</div>
          <div className="text-xs text-white/50">Signed-in home for your team</div>
        </div>
      </div>
      <ul className="space-y-2">
        {rows.map(([title, detail]) => (
          <li key={title} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
            <div className="text-sm font-semibold">{title}</div>
            <div className="text-xs text-white/50">{detail}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function HomeLanding() {
  return (
    <SiteFrame active="/">
      {/* hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-16 sm:px-6 md:grid-cols-[1.15fr_1fr] md:pt-20">
        <div>
          <div className="site-rise text-xs font-semibold tracking-[0.2em] text-white/45 uppercase">Nexus</div>
          <h1 className="site-rise mt-4 text-[2.4rem] leading-[1.08] font-semibold tracking-tight sm:text-5xl" style={{ animationDelay: "80ms" }}>
            A workspace for chat, calls, and files.
          </h1>
          <p className="site-rise mt-5 max-w-xl text-base leading-relaxed text-white/65 sm:text-lg" style={{ animationDelay: "160ms" }}>
            Sign in on the web, iPhone, Android, or Windows. Music lives in its own Music tab after you sign in.
          </p>
          <div className="site-rise mt-8 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: "240ms" }}>
            <a href="/register" className="site-btn inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-[#07090e]">
              Create account <ArrowRight className="size-4" />
            </a>
            <a href="/download" className="site-btn inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold">
              <Download className="size-4" /> Download
            </a>
          </div>
          <p className="site-rise mt-4 text-sm text-white/50" style={{ animationDelay: "320ms" }}>
            Already have an account?{" "}
            <a href="/login" className="font-semibold text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
              Sign in
            </a>
          </p>
        </div>
        <HeroPanel />
      </section>

      {/* live numbers */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-white/60">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#36d39a] opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-[#36d39a]" />
            </span>
            Live on Nexus right now
          </div>
          <LiveStats />
        </Reveal>
      </section>

      {/* features */}
      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <Reveal>
          <h2 className="text-3xl font-black tracking-tight sm:text-4xl">Everything you need</h2>
          <p className="mt-2 max-w-2xl text-white/60">One app instead of five. Here&apos;s what&apos;s inside.</p>
        </Reveal>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 4) * 80}>
              <a href={`/features#${slug(f.title)}`} className="site-card block h-full rounded-2xl bg-white/[.04] p-5 ring-1 ring-white/10">
                <div className="grid size-10 place-items-center rounded-lg border border-white/10 bg-white/5 text-xs font-semibold tracking-wide text-white/70">
                  {f.title.slice(0, 1)}
                </div>
                <div className="mt-4 font-bold">{f.title}</div>
                <p className="mt-1 text-sm text-white/60">{f.blurb}</p>
                <div className="mt-3 inline-flex items-center gap-1 text-sm font-semibold" style={{ color: f.color }}>
                  Learn more <ArrowRight className="size-3.5" />
                </div>
              </a>
            </Reveal>
          ))}
        </div>
      </section>

      {/* about us + artists */}
      <section id="about" className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-20 sm:px-6">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-3xl font-black tracking-tight sm:text-4xl">About us</h2>
              <p className="mt-2 max-w-2xl text-white/60">Nexus is made by a small independent team and a music label — these are our artists.</p>
            </div>
            <a href="/about" className="site-btn rounded-full bg-white/10 px-5 py-2.5 text-sm font-semibold ring-1 ring-white/15">
              More about us →
            </a>
          </div>
        </Reveal>
        <div className="mt-8">
          <ArtistGrid />
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <Reveal>
          <div className="rounded-2xl border border-white/10 bg-white/[.04] p-8 text-center sm:p-12">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Create an account</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/60">Free to join. An email address is enough.</p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <a href="/register" className="site-btn rounded-xl bg-white px-6 py-3 text-sm font-semibold text-[#07090e]">
                Create account
              </a>
              <a href="/contact" className="site-btn rounded-xl border border-white/15 px-6 py-3 text-sm font-semibold">
                Contact
              </a>
            </div>
          </div>
        </Reveal>
      </section>
    </SiteFrame>
  );
}
