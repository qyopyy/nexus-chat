/**
 * Nexus Write (1.88.0) — professional message templates.
 *
 * Plain starters for the situations people actually write about at work:
 * a subject line (for email) plus a body with [bracketed] bits to fill in.
 * They load into the Nexus Write editor, where the checker and the rewrite
 * panel can polish them further. All on-device, nothing is sent anywhere.
 */

export type WriteTemplate = {
  id: string;
  title: string;
  situation: string;
  subject?: string;
  body: string;
};

export const WRITE_TEMPLATES: WriteTemplate[] = [
  {
    id: "meeting-request",
    title: "Meeting request",
    situation: "Ask for a meeting with a clear ask and time options.",
    subject: "Meeting request: [topic]",
    body: "Hi [Name],\n\nI'd like to set up a short meeting to discuss [topic]. The goal is to [what you want to decide or agree on].\n\nWould any of these times work for you?\n• [Day] at [time]\n• [Day] at [time]\n\nThe meeting should take about [30] minutes. Happy to adjust if another time suits you better.\n\nBest regards,\n[Your name]",
  },
  {
    id: "follow-up",
    title: "Following up",
    situation: "A polite nudge when you're waiting on a reply.",
    subject: "Following up: [topic]",
    body: "Hi [Name],\n\nI hope you're doing well. I'm following up on [the email / proposal / request] I sent on [date] about [topic].\n\nI wanted to check whether you've had a chance to look at it, and whether you need anything else from me to move forward.\n\nNo rush if you're busy — a short reply whenever you get a moment would be great.\n\nBest regards,\n[Your name]",
  },
  {
    id: "thank-you",
    title: "Thank-you note",
    situation: "Thank someone properly after help, a meeting or an interview.",
    subject: "Thank you",
    body: "Hi [Name],\n\nThank you for [your time / your help / meeting with me] [today / yesterday]. I really appreciate [the specific thing they did or shared].\n\n[One sentence about what you'll do next, or what it meant to you.]\n\nThanks again — I look forward to [next step].\n\nWarm regards,\n[Your name]",
  },
  {
    id: "apology-delay",
    title: "Apology for a delay",
    situation: "Own a late reply or delivery without over-explaining.",
    subject: "Sorry for the delay: [topic]",
    body: "Hi [Name],\n\nI'm sorry for the delayed reply on [topic]. [One honest sentence about why, if it helps — no long story needed.]\n\nHere's where things stand: [current status]. I'll [the concrete next step] by [date/time].\n\nThank you for your patience.\n\nBest regards,\n[Your name]",
  },
  {
    id: "status-update",
    title: "Project status update",
    situation: "A short, structured update people can scan in seconds.",
    subject: "Status update: [project] — [date]",
    body: "Hi [Name / team],\n\nQuick update on [project]:\n\nDone since last time:\n• [Item 1]\n• [Item 2]\n\nNext up:\n• [Item 1] — by [date]\n• [Item 2] — by [date]\n\nBlockers or risks:\n• [Anything you need help with, or “None right now.”]\n\nBest regards,\n[Your name]",
  },
  {
    id: "decline-politely",
    title: "Declining politely",
    situation: "Say no clearly and kindly, with the door left open.",
    subject: "Re: [their request]",
    body: "Hi [Name],\n\nThank you for thinking of me for [the request / opportunity]. I've thought about it carefully, and I won't be able to take it on [right now / this time] because [brief, honest reason — e.g. my current workload].\n\nI hope we can find another way to work together soon. [Optional: suggest an alternative or a later date.]\n\nBest wishes,\n[Your name]",
  },
  {
    id: "introduction",
    title: "Introducing yourself",
    situation: "A first message to a new contact, short and concrete.",
    subject: "Introduction: [Your name], [your role]",
    body: "Hi [Name],\n\nMy name is [Your name] — I'm [your role] at [company / team]. [One sentence about what you do that's relevant to them.]\n\nI'm reaching out because [the specific reason]. I'd love to [the small, clear ask — e.g. hear your thoughts / explore working together].\n\nHappy to share more if useful.\n\nBest regards,\n[Your name]",
  },
  {
    id: "feedback-request",
    title: "Asking for feedback",
    situation: "Make it easy for someone to give you useful feedback.",
    subject: "Feedback request: [document / work]",
    body: "Hi [Name],\n\nWould you have a few minutes to look at [the document / draft / work] I shared? Your perspective would really help.\n\nI'd especially value your thoughts on:\n• [Question 1]\n• [Question 2]\n\nIf you could take a look by [date], that would be ideal — but honest first impressions are just as welcome.\n\nThank you,\n[Your name]",
  },
  {
    id: "out-of-office",
    title: "Out of office",
    situation: "Away message with dates, cover and an urgent route.",
    subject: "Out of office: [dates]",
    body: "Hello,\n\nThank you for your message. I'm out of office from [start date] to [end date] and won't be checking email regularly.\n\nFor anything urgent, please contact [Name] at [email/phone], who is covering for me. Otherwise I'll reply when I'm back on [return date].\n\nBest regards,\n[Your name]",
  },
  {
    id: "reschedule",
    title: "Rescheduling",
    situation: "Move a meeting without burning goodwill.",
    subject: "Rescheduling: [meeting name]",
    body: "Hi [Name],\n\nI'm sorry, but I need to reschedule our meeting planned for [original date/time]. [Brief reason, if appropriate.]\n\nWould any of these work instead?\n• [Day] at [time]\n• [Day] at [time]\n\nApologies again for the change, and thank you for understanding.\n\nBest regards,\n[Your name]",
  },
];

/** The full text a template drops into the editor (subject first for emails). */
export function templateText(t: WriteTemplate): string {
  return t.subject ? `Subject: ${t.subject}\n\n${t.body}` : t.body;
}
