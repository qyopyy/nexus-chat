import type { Metadata } from "next";
import { SITE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Nexus on Apple TV",
  description: "Install Nexus on Apple TV from TestFlight and sign in with your Nexus account.",
  alternates: { canonical: "/appletv" },
};

export default function AppleTvPage() {
  return (
    <main className="min-h-dvh bg-[#071433] text-white">
      <div className="mx-auto max-w-xl px-5 py-12">
        <a href={SITE.url} className="text-sm text-white/50">Nexus</a>
        <h1 className="mt-3 text-3xl font-black">Nexus on Apple TV</h1>
        <p className="mt-2 text-white/70">The Apple TV app is Nexus full screen. Chat, servers, and the rest of the site open with the Siri remote.</p>
        <ol className="mt-6 space-y-3 text-sm text-white/80">
          <li><b>1.</b> On the Apple TV, open the App Store and install TestFlight. Sign in with the Apple ID that owns the Nexus developer account.</li>
          <li><b>2.</b> After the TestFlight build finishes processing, open TestFlight. Nexus appears under Apps.</li>
          <li><b>3.</b> Install Nexus, then open it. Sign in with your Nexus account, the same one you use on the phone.</li>
          <li><b>4.</b> The corner shows a 6-letter code. On your phone, open Nexus, then Apps, then Subvita. Type that code. The pad moves and clicks on the TV, and Send link plays a video there.</li>
          <li><b>5.</b> Swipe the clickpad to move. Click to open a chat. The Menu button goes back.</li>
        </ol>
        <p className="mt-6 text-sm text-white/55">The first build is uploaded from GitHub Actions → Nexus Apple TV. Apple usually takes a few minutes, sometimes longer, before TestFlight shows it. A different Apple ID on the TV needs a public TestFlight link from App Store Connect, saved on the beta page as Nexus TV.</p>
      </div>
    </main>
  );
}
