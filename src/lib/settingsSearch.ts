/** Find a Nexus settings page or control from a short search. */

export type SettingsHit = {
  section: string;
  title: string;
  keywords: string[];
};

export const SETTINGS_INDEX: SettingsHit[] = [
  { section: "account", title: "My Account", keywords: ["profile", "avatar", "username", "banner", "bio"] },
  { section: "connections", title: "Connections", keywords: ["spotify", "tesla", "linked"] },
  { section: "privacy", title: "Privacy & Safety", keywords: ["dm", "friends", "online", "receipts", "block"] },
  { section: "privacy", title: "Wump location", keywords: ["wump", "live", "location", "precision", "nearby", "ghost"] },
  { section: "network", title: "Network & Ad blocking", keywords: ["dns", "ads", "network"] },
  { section: "language", title: "Language", keywords: ["english", "hungarian", "translate"] },
  { section: "appearance", title: "Appearance & fonts", keywords: ["theme", "font", "wallpaper", "accent"] },
  { section: "accessibility", title: "Accessibility", keywords: ["motion", "contrast", "captions", "haptics"] },
  { section: "chat", title: "Chat & Typing", keywords: ["enter", "emoji", "spoiler", "clock", "sounds", "compact", "seconds", "text size"] },
  { section: "emojis", title: "Custom emojis", keywords: ["emoji", "sticker"] },
  { section: "voice", title: "Voice & Video", keywords: ["microphone", "camera", "noise", "call"] },
  { section: "vavatar", title: "V-Avatar", keywords: ["avatar", "studio"] },
  { section: "notifications", title: "Notifications", keywords: ["push", "quiet", "alerts", "preview"] },
  { section: "advanced", title: "Data & Advanced", keywords: ["export", "delete", "reset"] },
];

export function searchSettings(query: string, index: SettingsHit[] = SETTINGS_INDEX): SettingsHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 1) return [];
  return index.filter((item) => {
    if (item.title.toLowerCase().includes(q)) return true;
    return item.keywords.some((word) => word.includes(q) || q.includes(word));
  });
}
