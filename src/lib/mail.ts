// Nexus Mail keeps letters on this device and can hand a finished one to a Nexus chat.
// The shaping rules are pure so they can be tested without a browser.

export type MailFolder = "inbox" | "sent" | "drafts";
export type Letter = {
  id: string;
  folder: MailFolder;
  to: string;
  from: string;
  subject: string;
  body: string;
  at: number;
  read: boolean;
};

const MAX_SUBJECT = 80;
const MAX_BODY = 4000;
const MAX_NAME = 32;

export function cleanMailName(s: string): string {
  return s.replace(/^@+/, "").replace(/[<>"'&\\]/g, "").trim().slice(0, MAX_NAME);
}
export function cleanSubject(s: string): string {
  return s.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_SUBJECT);
}
export function cleanMailBody(s: string): string {
  return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, MAX_BODY);
}

/** What still has to be filled in before a letter can be sent. */
export function letterProblem(to: string, subject: string, body: string): string | null {
  if (cleanMailName(to).length < 2) return "Write the Nexus username you are sending to.";
  if (!cleanSubject(subject)) return "Add a subject.";
  if (cleanMailBody(body).length < 1) return "Write a message.";
  return null;
}

/** The chat message a letter becomes. The subject stays on the first line. */
export function formatLetter(subject: string, body: string): string {
  const s = cleanSubject(subject);
  const b = cleanMailBody(body);
  return s ? `${s}\n\n${b}` : b;
}

export function searchLetters(list: Letter[], q: string): Letter[] {
  const n = q.trim().toLowerCase();
  if (!n) return list;
  return list.filter((l) => `${l.to} ${l.from} ${l.subject} ${l.body}`.toLowerCase().includes(n));
}

export function unreadCount(list: Letter[]): number {
  return list.filter((l) => l.folder === "inbox" && !l.read).length;
}

export function markRead(list: Letter[], id: string): Letter[] {
  return list.map((l) => (l.id === id ? { ...l, read: true } : l));
}

export function upsertLetter(list: Letter[], letter: Letter): Letter[] {
  const rest = list.filter((l) => l.id !== letter.id);
  return [letter, ...rest].slice(0, 200);
}
