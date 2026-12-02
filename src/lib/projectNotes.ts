export const PROJECT_NOTES = [
  { title: "A desk for the update", body: "Nexus Project is a set of pages for the tools in 1.19.0. The site nav opens it." },
  { title: "Quiet hours you can check", body: "Pick a start and an end. The page tells you whether the current hour is inside that window, including a window that crosses midnight." },
  { title: "A first look at links", body: "Paste a link. Nexus flags a missing https scheme, a known shortener, and a host that is trying to look like a sign-in page." },
  { title: "Settings on the account", body: "Accent, quiet hours, bookmarks, status, saved replies, labels, read later, mutes, link reports, and an audit row are stored for the signed-in user." },
  { title: "Other people see only a status", body: "A custom status can be read by any signed-in person. Every other new table is limited to the person who wrote the row." },
  { title: "A morning health check", body: "Vercel calls the health route once a day. The route answers only a scheduled call or a request that carries the cron secret." },
] as const;

export function noteCount() {
  return PROJECT_NOTES.length;
}
