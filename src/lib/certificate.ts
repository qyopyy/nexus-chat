// Shield 360 proof-of-creation certificate (PDF) — evidence of what was registered, by whom, and when.
import { Pdf } from "./pdf";
import type { SealRow, ShieldWork } from "./shield";

const dt = (d: string) => new Date(d).toLocaleString("en-US", { dateStyle: "long", timeStyle: "long", timeZone: "UTC" });
const dur = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "—");
const size = (n: number | null) => (n ? (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`) : "—");

export function buildCertificate(w: ShieldWork, owner: { name: string; username: string }) {
  const pdf = new Pdf({ title: `Proof of Registration – ${w.title}`, author: "Nexus Shield 360" });
  pdf.footer = `Nexus Shield 360 · Certificate ${w.id}`;
  pdf.h1("Certificate of Registration");
  pdf.para("Nexus Shield 360 — audio fingerprint protection", { size: 10, color: "0.42 0.43 0.47", gap: 12 });
  pdf.para(
    [
      { t: "This certifies that the recording below was registered in Nexus Shield 360 by " },
      { t: `${owner.name} (@${owner.username})`, b: true },
      { t: " on " },
      { t: dt(w.created_at), b: true },
      { t: ". At registration Nexus computed an audio fingerprint of the full recording and a SHA-256 hash of the exact file that was uploaded. Those values are stored on Nexus servers with the registration time and cannot be edited by the owner." },
    ],
    { gap: 10 },
  );
  pdf.h2("Recording");
  pdf.table(
    [
      ["Title", w.title],
      ["Artist", w.artist || "—"],
      ["ISRC", w.isrc || "—"],
      ["UPC", w.upc || "—"],
      ["Duration", dur(w.duration)],
      ["Original file", `${w.file_name || "—"} (${size(w.bytes)})`],
    ],
    { widths: [0.26, 0.74] },
  );
  pdf.h2("Registration evidence");
  pdf.table(
    [
      ["Registration ID", w.id],
      ["Registered (UTC)", dt(w.created_at)],
      ["Registered by", `${owner.name} (@${owner.username})`],
      ["File SHA-256", w.sha256 || "not recorded"],
      ["Fingerprint", `${w.hash_count.toLocaleString("en-US")} landmarks across the full recording`],
      ["Protection status", w.status === "locked" ? (w.unlock_at ? `Locked until ${dt(w.unlock_at)}` : "Locked") : "Unlocked (Content ID tracking)"],
      ["Certificate issued (UTC)", dt(new Date().toISOString())],
    ],
    { widths: [0.26, 0.74] },
  );
  pdf.h2("How to check it");
  pdf.bullets([
    "Compute the SHA-256 hash of your original file (macOS/Linux: shasum -a 256 file.wav · Windows: certutil -hashfile file.wav SHA256) and compare it with the hash above.",
    "Nexus support can confirm the registration ID, time and hash from its records on request.",
    "Keep this certificate together with your project files, stems, session files and drafts — together they show when the work existed and who had it.",
  ]);
  pdf.para([{ t: "This certificate records a registration in Nexus. It is evidence of possession at a point in time, not an official copyright registration or a legal ruling on ownership.", i: true }], { size: 9, color: "0.42 0.43 0.47" });
  return pdf.output();
}

export type PackEntry = { work: ShieldWork; seals: SealRow[]; blocked: number };

/**
 * Proof-of-ownership pack (1.74.0) — one PDF bundling everything Nexus holds
 * for a song (or the whole catalog): the registration record and file hash,
 * the metadata seal and its full history, credits, lock status and how many
 * uploads were blocked. Built to attach to a DMCA dispute or counter-notice.
 * Everything in it comes from the stored records — nothing is estimated.
 */
export function buildOwnershipPack(entries: PackEntry[], owner: { name: string; username: string }) {
  const pdf = new Pdf({ title: entries.length === 1 ? `Proof of ownership – ${entries[0].work.title}` : "Proof of ownership — catalog", author: "Nexus Shield 360" });
  pdf.footer = `Nexus Shield 360 · Proof-of-ownership pack · ${owner.name} (@${owner.username})`;
  pdf.h1("Proof of Ownership Pack");
  pdf.para("Nexus Shield 360 — the ownership evidence Nexus holds, in one document", { size: 10, color: "0.42 0.43 0.47", gap: 12 });
  pdf.para(
    [
      { t: "Prepared for " },
      { t: `${owner.name} (@${owner.username})`, b: true },
      { t: " on " },
      { t: dt(new Date().toISOString()), b: true },
      { t: `. ${entries.length} song${entries.length === 1 ? "" : "s"}. Attach this pack to a takedown dispute or counter-notice: it shows when each recording was registered with Nexus, the fingerprint and file hash computed at registration, the sealed credits, and the protection history since.` },
    ],
    { gap: 12 },
  );
  if (entries.length > 1) {
    pdf.h2("Catalog summary");
    pdf.table(
      [
        ["Song", "Registered (UTC)", "ISRC", "Sealed", "Blocked uploads"],
        ...entries.map(({ work: w, seals, blocked }) => [w.title, new Date(w.created_at).toISOString().slice(0, 10), w.isrc || "—", seals.length ? "Yes" : "No", String(blocked)]),
      ],
      { widths: [0.34, 0.2, 0.2, 0.1, 0.16], header: true, size: 9 },
    );
  }
  for (const { work: w, seals, blocked } of entries) {
    pdf.h2(w.title);
    pdf.table(
      [
        ["Artist", w.artist || "—"],
        ["ISRC", w.isrc || "—"],
        ["UPC / EAN", w.upc || "—"],
        ["Duration", dur(w.duration)],
        ["Original file", `${w.file_name || "—"} (${size(w.bytes)})`],
        ["Registered (UTC)", dt(w.created_at)],
        ["Registration ID", w.id],
        ["File SHA-256", w.sha256 || "not recorded"],
        ["Fingerprint", `${w.hash_count.toLocaleString("en-US")} landmarks across the full recording`],
        ["Protection status", w.status === "locked" ? (w.unlock_at ? `Locked until ${dt(w.unlock_at)}` : "Locked") : "Unlocked"],
        ["Blocked uploads on Nexus", String(blocked)],
        ["ACRCloud", w.acr_status === "ready" ? "Registered in the owner's bucket" : w.acr_status === "pending" ? "Registration pending" : "Not registered"],
      ],
      { widths: [0.26, 0.74] },
    );
    const credits = w.credits ?? [];
    if (credits.length) {
      pdf.para([{ t: "Credits", b: true }], { size: 10.5, gap: 2 });
      pdf.table(
        [["Name", "Role", "Split", "IPI"], ...credits.map((c) => [c.name, c.role, c.split != null ? `${c.split}%` : "—", c.ipi || "—"])],
        { widths: [0.4, 0.26, 0.14, 0.2], header: true, size: 9.5 },
      );
    }
    if (seals.length) {
      pdf.para([{ t: "Metadata seals", b: true }], { size: 10.5, gap: 2 });
      pdf.para("Each seal is a SHA-256 fingerprint of the title, artists, codes, credits and audio hash exactly as stored at that moment. A later edit breaks the current seal — the history below is the audit trail.", { size: 9.5, color: "0.42 0.43 0.47", gap: 4 });
      pdf.table(
        [["Sealed (UTC)", "Seal (SHA-256)"], ...seals.map((s) => [dt(s.created_at), s.seal])],
        { widths: [0.3, 0.7], header: true, size: 8.5 },
      );
    } else {
      pdf.para("Metadata not sealed yet — seal it in Shield 360 to add a timestamped seal to this pack.", { size: 9.5, color: "0.42 0.43 0.47", gap: 6 });
    }
  }
  pdf.h2("How to use this pack");
  pdf.bullets([
    "Attach it to a counter-notice or dispute: it shows the work existed, registered to you, before the claim.",
    "Keep the original file — anyone can verify its SHA-256 against the hash recorded here (macOS/Linux: shasum -a 256 file.wav · Windows: certutil -hashfile file.wav SHA256).",
    "Nexus support can confirm registration IDs, times and hashes from its records on request.",
  ]);
  pdf.para([{ t: "This pack records registrations in Nexus. It is evidence of possession at a point in time, not an official copyright registration or a legal ruling on ownership.", i: true }], { size: 9, color: "0.42 0.43 0.47" });
  return pdf.output();
}
