import type { Metadata } from "next";
import { SITE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Terms & Community Guidelines",
  description: "The rules for using Nexus: zero tolerance for abuse, how reporting and blocking work, and how to reach the team.",
  alternates: { canonical: "/guidelines" },
};

const SUPPORT_EMAIL = "owner@qyopy.hu";

export default function GuidelinesPage() {
  const updated = "December 28, 2026";
  return (
    <main className="h-full overflow-y-auto bg-[#0b0c0f] text-white/90">
      <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="text-sm font-medium tracking-wide text-white/45">
          <a href={SITE.url} className="hover:text-white">
            Nexus
          </a>
          {" · "}Terms & Community Guidelines
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Terms & Community Guidelines</h1>
        <p className="mt-2 text-sm text-white/50">Last updated: {updated}</p>

        <div className="mt-10 space-y-8 text-[15px] leading-relaxed text-white/75">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">The short version</h2>
            <p>
              Nexus is a place to talk with your people. By creating an account you agree to these terms and guidelines.{" "}
              <span className="text-white/90">We have zero tolerance for abusive or objectionable content and for users who produce it.</span>{" "}
              If you break the rules we can remove content, suspend or ban the account — and for the worst behaviour we act first and ask questions later.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Not allowed on Nexus</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>Harassment, bullying, threats, or encouraging violence against anyone</li>
              <li>Hate speech or discrimination based on who someone is</li>
              <li>Sexual content involving minors — ever, in any form — and non-consensual sexual content of anyone</li>
              <li>Content that promotes self-harm or suicide</li>
              <li>Spam, scams, phishing, malware, or deceptive impersonation</li>
              <li>Graphic gore, animal abuse, or content whose main purpose is to shock</li>
              <li>Selling or facilitating illegal goods or services</li>
              <li>Sharing someone else&apos;s private information (doxxing) or content you don&apos;t have the rights to</li>
            </ul>
            <p>
              These rules cover everything you put on Nexus: messages, profiles, usernames, statuses, photos, NexusGram posts, shared files and pages, and voice/video calls. A staff-managed word
              filter also blocks a list of banned words in messages, usernames, display names, statuses and bios.
            </p>
          </section>

          <section id="report" className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Reporting and blocking</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <span className="text-white/90">Report anything.</span> Every message, profile, NexusGram post and shared item has a Report option. Pick a reason (spam, harassment, hate, sexual
                content, violence, self-harm, impersonation, or other) and it goes straight to the staff moderation queue.
              </li>
              <li>
                <span className="text-white/90">We act fast.</span> The team reviews reports within 24 hours — usually much sooner — and can delete content, warn, suspend or ban accounts. Accounts
                with several unresolved reports are flagged automatically.
              </li>
              <li>
                <span className="text-white/90">Block freely.</span> Blocking is on every profile. A blocked person can&apos;t message or call you, their messages and posts are hidden from you, and
                their calls are declined automatically. Manage your list in Settings → Privacy & Safety.
              </li>
              <li>
                <span className="text-white/90">Found something on a public link?</span> If you&apos;re signed in, use the “Report this content” button on the share page. Otherwise email us the
                link at{" "}
                <a className="text-white underline decoration-white/30 underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
                  {SUPPORT_EMAIL}
                </a>{" "}
                and we&apos;ll review it the same way.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Enforcement</h2>
            <p>
              Depending on severity we may remove the content, issue a recorded warning, suspend the account for a set time, or ban it permanently. Severe or illegal content (especially anything
              involving minors) is removed immediately, the account is banned, and we cooperate with lawful requests from authorities. You can appeal any decision by emailing{" "}
              <a className="text-white underline decoration-white/30 underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Your account</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>You&apos;re responsible for what your account posts and sends, and for keeping your sign-in secure.</li>
              <li>Don&apos;t create accounts to evade a ban or to impersonate someone else.</li>
              <li>
                You can delete your account at any time in Settings → My Account → Delete account. Deletion removes your profile and uploaded files and signs you out everywhere; it can&apos;t be
                undone.
              </li>
              <li>
                How we handle your data is described in the{" "}
                <a className="text-white underline decoration-white/30 underline-offset-2" href="/privacy">
                  Privacy Policy
                </a>
                .
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Our apps and what you make with them</h2>
            <p>
              What you make is yours: your songs, recordings, videos, pictures and messages. You give us only the permission it takes to store them and show them to the people you choose.
            </p>
            <p>
              The apps are ours: Nexus Chat, 999 Studio, Nexus Snap and the rest, with their code, designs, names, icons and sounds. Use them as they are offered. Don&apos;t copy them, take them apart to rebuild them, run copies of them for other people,
              get around their security, or collect data from them with automated tools. If you find a security problem, tell us at{" "}
              <a className="text-white underline decoration-white/30 underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>{" "}
              before anyone else, and we won&apos;t hold looking for it against you.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Contact & support</h2>
            <p>
              Questions, appeals, safety concerns or anything else: email{" "}
              <a className="text-white underline decoration-white/30 underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>{" "}
              or use the in-app{" "}
              <a className="text-white underline decoration-white/30 underline-offset-2" href="/contact">
                contact page
              </a>
              . If someone is in immediate danger, contact your local emergency services first.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Changes</h2>
            <p>
              We may update these terms and guidelines. Material changes bump the version, and existing accounts are asked to accept the new version on their next sign-in. Continued use of Nexus
              after changes means you accept them.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
