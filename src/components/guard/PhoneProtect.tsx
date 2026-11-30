"use client";

import { useState } from "react";
import { supabase, errorText } from "@/lib/supabase";
import { toast } from "@/store/app";
import { defendFile } from "@/lib/nexusDefend";
import { deviceLimits, phonePlatform, privacyFindings, scanProfileText, threatSummary, type Finding, type PhonePlatform } from "@/lib/phoneProtect";

function tone(level: Finding["level"]) {
  return level === "bad" ? "text-red-300" : level === "warn" ? "text-amber-200" : "text-emerald-300";
}

export default function PhoneProtect({ twoFactor }: { twoFactor: boolean }) {
  const platform: PhonePlatform = typeof navigator === "undefined" ? "other" : phonePlatform(navigator.userAgent);
  const limits = deviceLimits(platform);
  const privacy = privacyFindings({ twoFactor, locationSharing: null, encryptedDms: null });
  const [fileNote, setFileNote] = useState<Finding[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [username, setUsername] = useState("");
  const [profileFlags, setProfileFlags] = useState<Finding[] | null>(null);
  const [kind, setKind] = useState<"link" | "profile" | "file">("link");
  const [target, setTarget] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const scanFile = async (file: File) => {
    setScanning(true);
    try {
      const report = await defendFile(file);
      setFileNote(report.findings.map((item) => ({ level: item.level === "block" ? "bad" : item.level === "warn" ? "warn" : "ok", text: item.detail })));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Scan failed", "error");
    } finally {
      setScanning(false);
    }
  };

  const scanProfile = async () => {
    const name = username.trim().replace(/^@/, "");
    if (!name) return;
    const { data } = await supabase.from("profiles").select("username, display_name, bio").ilike("username", name).maybeSingle();
    const row = data as { username?: string; display_name?: string; bio?: string | null } | null;
    setProfileFlags(scanProfileText({
      username: row?.username || name,
      displayName: row?.display_name || name,
      bio: row?.bio || "",
    }).flags);
  };

  const send = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("file_scam_report", { p_kind: kind, p_target: target.trim(), p_note: note.trim() });
    setBusy(false);
    if (error) {
      toast(/scam_reports|file_scam_report|schema cache/i.test(error.message) ? "Scam reports need the new database migration before they can be saved." : errorText(error), "error");
      return;
    }
    setTarget("");
    setNote("");
    toast("Report sent. The team can see it. The other person is not told who sent it.", "success");
  };

  return (
    <section className="space-y-4">
      <section className="rounded-3xl bg-[#111114] p-5 ring-1 ring-white/[.06]">
        <h2 className="font-serif text-2xl">Phone protection</h2>
        <p className="mt-1 text-[13px] leading-snug text-[#a39e96]">
          {platform === "ios" ? "This iPhone" : platform === "android" ? "This Android phone" : "This device"} cannot be scanned like a desktop antivirus. Nexus does not replace Malwarebytes, Play Protect, or iOS updates.
        </p>
        <ul className="mt-3 space-y-1.5 text-[13px] text-[#d9d3c8]">
          {limits.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>

      <section className="rounded-3xl bg-[#111114] p-5 ring-1 ring-white/[.06]">
        <h2 className="font-serif text-2xl">Threat and privacy check</h2>
        <ul className="mt-3 space-y-1.5 text-[13px]">
          {privacy.map((item) => <li key={item.text} className={tone(item.level)}>{item.text}</li>)}
        </ul>
        <p className="mt-2 text-xs text-[#8d8880]">Result: {threatSummary(privacy)}.</p>
      </section>

      <section className="rounded-3xl bg-[#111114] p-5 ring-1 ring-white/[.06]">
        <h2 className="font-serif text-2xl">Malware scan</h2>
        <p className="mt-1 text-[13px] text-[#a39e96]">Choose a file or an Android APK. Nexus reads its structure on this device and does not upload the package.</p>
        <label className="mt-3 inline-flex cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-black">
          {scanning ? "Scanning…" : "Choose a file"}
          <input type="file" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void scanFile(file); event.target.value = ""; }} />
        </label>
        {fileNote && (
          <ul className="mt-3 space-y-1 text-[13px]">
            {fileNote.map((item) => <li key={item.text} className={tone(item.level)}>{item.text}</li>)}
          </ul>
        )}
      </section>

      <section className="rounded-3xl bg-[#111114] p-5 ring-1 ring-white/[.06]">
        <h2 className="font-serif text-2xl">Fake or scam profile</h2>
        <p className="mt-1 text-[13px] text-[#a39e96]">Looks at the public name and bio for support impersonation, payment pressure, and off-app chats. A quiet result is not proof the person is real.</p>
        <div className="mt-3 flex gap-2">
          <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="@username" className="min-w-0 flex-1 rounded-xl bg-white/[.06] px-4 py-3 text-sm outline-none ring-1 ring-white/10" />
          <button type="button" onClick={() => void scanProfile()} className="rounded-xl bg-white/10 px-4 text-sm font-bold">Scan</button>
        </div>
        {profileFlags && <ul className="mt-3 space-y-1 text-[13px]">{profileFlags.map((item) => <li key={item.text} className={tone(item.level)}>{item.text}</li>)}</ul>}
      </section>

      <section className="rounded-3xl bg-[#111114] p-5 ring-1 ring-white/[.06]">
        <h2 className="font-serif text-2xl">Report a scam</h2>
        <p className="mt-1 text-[13px] text-[#a39e96]">Send a link, a username, or a file name to the Nexus team. They are not told your name by the form itself.</p>
        <div className="mt-3 space-y-2">
          <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className="w-full rounded-xl bg-white/[.06] px-3 py-2 text-sm">
            <option value="link">Link</option>
            <option value="profile">Profile</option>
            <option value="file">File</option>
          </select>
          <input value={target} onChange={(event) => setTarget(event.target.value.slice(0, 500))} placeholder={kind === "link" ? "https://…" : kind === "profile" ? "@username" : "File name"} className="w-full rounded-xl bg-white/[.06] px-4 py-3 text-sm outline-none ring-1 ring-white/10" />
          <textarea value={note} onChange={(event) => setNote(event.target.value.slice(0, 1000))} rows={3} placeholder="What happened? (optional)" className="w-full rounded-xl bg-white/[.06] px-4 py-3 text-sm outline-none ring-1 ring-white/10" />
          <button type="button" disabled={busy || target.trim().length < 1} onClick={() => void send()} className="rounded-xl bg-red-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{busy ? "Sending…" : "Send report"}</button>
        </div>
      </section>
    </section>
  );
}
