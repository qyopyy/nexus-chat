export const PROJECT_VERSION = "1.19.0";

export type ProjectLink = { href: string; title: string; body: string; area: "Nexus" | "Supabase" | "Vercel" };

export const PROJECT_LINKS: ProjectLink[] = [
  { href: "/project/notes", title: "Release notes", body: "What 1.19.0 adds across chat, account tools, and the deploy.", area: "Nexus" },
  { href: "/project/shortcuts", title: "Shortcuts", body: "The keys that move you around Nexus on a computer.", area: "Nexus" },
  { href: "/project/start", title: "Setup list", body: "A short list you can tick off on this device.", area: "Nexus" },
  { href: "/project/quiet", title: "Quiet hours", body: "See whether this hour is inside the window you choose.", area: "Nexus" },
  { href: "/project/safety", title: "Link check", body: "A first look at a link before you open it.", area: "Nexus" },
  { href: "/project/devices", title: "This device", body: "Name the browser you are using. It stays on this device.", area: "Nexus" },
  { href: "/project/themes", title: "Accent", body: "Preview teal, gold, violet, or rose.", area: "Nexus" },
  { href: "/project/export", title: "Export", body: "Download the Project settings stored on this device.", area: "Nexus" },
  { href: "/project/digest", title: "Digest", body: "What the morning health note covers, and when it runs.", area: "Vercel" },
  { href: "/project/search", title: "Find a tool", body: "Filter this update by name.", area: "Nexus" },
  { href: "/project/privacy", title: "What is stored", body: "Which new tables exist, and who can read a row.", area: "Supabase" },
  { href: "/project/prefs", title: "Account prefs", body: "Quiet hours and accent saved on your account.", area: "Supabase" },
  { href: "/project/bookmarks", title: "Bookmarks", body: "Keep a message you can still open.", area: "Supabase" },
  { href: "/project/status", title: "Status", body: "A short line other signed-in people can read.", area: "Supabase" },
  { href: "/project/replies", title: "Saved replies", body: "Lines you send often, stored on your account.", area: "Supabase" },
  { href: "/project/labels", title: "Chat labels", body: "A short label on a conversation you are in.", area: "Supabase" },
  { href: "/project/later", title: "Read later", body: "Set a message aside without leaving the chat.", area: "Supabase" },
  { href: "/project/mutes", title: "Mutes", body: "Silence a conversation until a time you pick.", area: "Supabase" },
  { href: "/project/reports", title: "Link reports", body: "Save a link you want the team to look at.", area: "Supabase" },
  { href: "/project/audit", title: "Your log", body: "A note of Project actions on your account.", area: "Supabase" },
];

export function linksFor(area: ProjectLink["area"]) {
  return PROJECT_LINKS.filter((item) => item.area === area);
}
