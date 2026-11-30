/**
 * Phone protection checks Nexus can actually do.
 * iOS and Android do not let a normal app scan other apps or the system the way Malwarebytes can on a desktop.
 */

export type PhonePlatform = "ios" | "android" | "other";
export type Finding = { level: "ok" | "warn" | "bad"; text: string };

const SCAM = [
  [/seed phrase|recovery phrase|private key/i, "Asks for a wallet seed or private key."],
  [/wallet\s*connect|connect your wallet/i, "Pushes a wallet connection."],
  [/double your|guaranteed (profit|return)|investment opportunity/i, "Promises easy money."],
  [/gift card|steam card|google play card/i, "Asks for gift cards, a common scam."],
  [/verify your account|account (locked|suspended)|support (agent|team) will/i, "Pretends to be account support."],
  [/whatsapp|telegram|signal me/i, "Moves the chat off Nexus."],
  [/urgent|act now|limited time|last chance/i, "Uses pressure to rush you."],
  [/send (btc|bitcoin|eth|usdt|crypto)/i, "Asks you to send cryptocurrency."],
] as const;

export function phonePlatform(ua: string): PhonePlatform {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

export function deviceLimits(platform: PhonePlatform): string[] {
  if (platform === "ios") {
    return [
      "iPhone does not let Nexus scan other apps or the system.",
      "Protection here is link checks, files you choose, and settings you confirm.",
      "The strongest step is still Settings → General → Software Update.",
    ];
  }
  if (platform === "android") {
    return [
      "Nexus cannot list or scan apps that are already installed.",
      "You can hand it an APK. It checks the package structure, not a virus-signature list.",
      "Play Protect and system updates still matter. This does not replace them.",
    ];
  }
  return ["On a computer, Nexus checks links and files you choose. It is not a desktop antivirus."];
}

export function privacyFindings(input: { twoFactor: boolean; locationSharing: boolean | null; encryptedDms: boolean | null }): Finding[] {
  const out: Finding[] = [];
  out.push(input.twoFactor ? { level: "ok", text: "Two-factor sign-in is on." } : { level: "bad", text: "Two-factor sign-in is off. A stolen password is enough to enter the account." });
  if (input.locationSharing == null) out.push({ level: "warn", text: "Location sharing was not checked here. Open Locator to see who can see a pin." });
  else out.push(input.locationSharing ? { level: "warn", text: "Location sharing is on. Turn it off when you are done, and only invite people you know." } : { level: "ok", text: "Location sharing is off." });
  if (input.encryptedDms == null) out.push({ level: "warn", text: "Encrypted DMs were not checked on this screen." });
  else out.push(input.encryptedDms ? { level: "ok", text: "Encrypted DMs are on for this device." } : { level: "warn", text: "Encrypted DMs are off. Message text can be read by the service." });
  return out;
}

export function scanProfileText(input: { username: string; displayName: string; bio: string; createdAt?: string | null; now?: number }): { flags: Finding[] } {
  const flags: Finding[] = [];
  const blob = `${input.displayName}\n${input.bio}`;
  for (const [pattern, text] of SCAM) {
    if (pattern.test(blob)) flags.push({ level: "bad", text });
  }
  const official = /nexus (support|staff|admin)|official support|apple support|google support/i.test(input.displayName);
  const handle = input.username.toLowerCase();
  if (official && !/^(nexus|support|staff)$/.test(handle)) {
    flags.push({ level: "bad", text: "The name claims to be official support. Real staff do not ask for passwords in chat." });
  }
  if (input.createdAt) {
    const age = (input.now ?? Date.now()) - Date.parse(input.createdAt);
    if (Number.isFinite(age) && age < 3 * 86_400_000 && flags.some((flag) => flag.level === "bad")) {
      flags.push({ level: "warn", text: "The account is only a few days old and the text already looks like a scam." });
    }
  }
  if (!flags.length) flags.push({ level: "ok", text: "Nothing in the name or bio matches the scam patterns Nexus knows. That is not a guarantee." });
  return { flags };
}

export function threatSummary(findings: Finding[]): "clear" | "review" | "block" {
  if (findings.some((item) => item.level === "bad")) return "block";
  if (findings.some((item) => item.level === "warn")) return "review";
  return "clear";
}
