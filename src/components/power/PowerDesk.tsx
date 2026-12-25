"use client";

import { useState } from "react";
import { ArrowLeft, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { EventTool, FlashcardsTool, KanbanTool, MeetingTool, PackingTool } from "./PlanTools";
import { SetlistTool } from "./SetlistTool";
import { BudgetTool, FocusTool, HabitsTool, InvoiceTool, KeyTool, RolloutTool, TempoTool } from "./StudioTools";
import { ContrastTool, PasswordTool, TextTool, WorldClockTool } from "./LifeTools";
import { BirthdaysTool, DataExportTool, GuestbookTool, MoodTool, PollTemplatesTool, ScheduledTool, StatusWidgetTool } from "./SocialTools";
import { CountdownsTool, DebtPayoffTool, DecisionTool, PracticeTool, SongStructureTool } from "./PowerTools2";
import { FreelanceRateTool, SplitCalculatorTool, SubscriptionTrackerTool } from "./NightlyDeskTools";
import { AspectTool, BaseLabTool, DiscountTool, MeetingCostTool, NumberLabTool, SavingsGoalTool, TeamPickerTool, TimeDateTool, UnitPriceTool, VatTool } from "./MegaTools";
import { BmiTdeeTool, BreathingTool, DownloadTimeTool, FuelCostTool, LoanPlannerTool, ScreenPpiTool, StopwatchTool } from "./MegaTools2";
import { EnergyCostTool, PaycheckLabTool } from "./MegaTools3";
import { useStored } from "@/components/apps/pro/kit";
import { toggleId } from "@/lib/mega195";

export const POWER_SECTIONS = [
  { id: "plan", label: "Plan & organise", tools: ["kanban", "meeting", "event", "packing", "flashcards", "countdowns"] },
  { id: "create", label: "Create & perform", tools: ["setlist", "tempo", "key", "rollout", "songstructure", "practice", "aspect"] },
  { id: "money", label: "Money & focus", tools: ["budget", "habits", "focus", "invoice", "debtpayoff", "splitcalc", "ratecalc", "subs", "savings", "unitprice", "discount", "vat", "meetingcost", "loan", "fuel", "paycheck"] },
  { id: "life", label: "Everyday", tools: ["password", "text", "worldclock", "contrast", "statuswidget", "dataexport", "decision", "numberlab", "baselab", "timedate", "bmi", "dltime", "screenppi", "stopwatch", "breathing", "energy"] },
  { id: "social", label: "Chat & people", tools: ["scheduled", "guestbook", "mood", "polls", "birthdays", "teampicker"] },
] as const;

/** Tool catalogue for the favourites strip (1.95.0): id → title/emoji/section. */
const TOOL_INDEX: { id: string; emoji: string; title: string; section: string }[] = [
  { id: "kanban", emoji: "🗂️", title: "Kanban board", section: "plan" },
  { id: "meeting", emoji: "🧭", title: "Meeting agenda & actions", section: "plan" },
  { id: "event", emoji: "🎟️", title: "Event planner & RSVP", section: "plan" },
  { id: "packing", emoji: "🎒", title: "Packing list", section: "plan" },
  { id: "flashcards", emoji: "🧠", title: "Flashcards", section: "plan" },
  { id: "countdowns", emoji: "⏳", title: "Countdowns", section: "plan" },
  { id: "setlist", emoji: "🎤", title: "Gig setlist builder", section: "create" },
  { id: "tempo", emoji: "⏱️", title: "Tap tempo & delay calculator", section: "create" },
  { id: "key", emoji: "🎹", title: "Key & chords explorer", section: "create" },
  { id: "rollout", emoji: "🚀", title: "Release rollout planner", section: "create" },
  { id: "songstructure", emoji: "🧱", title: "Song structure planner", section: "create" },
  { id: "practice", emoji: "🎹", title: "Practice journal", section: "create" },
  { id: "aspect", emoji: "🖼️", title: "Aspect Ratio Studio", section: "create" },
  { id: "budget", emoji: "💶", title: "Budget planner", section: "money" },
  { id: "habits", emoji: "🔥", title: "Habit tracker", section: "money" },
  { id: "focus", emoji: "🍅", title: "Focus timer", section: "money" },
  { id: "invoice", emoji: "🧾", title: "Gig invoice calculator", section: "money" },
  { id: "debtpayoff", emoji: "🧨", title: "Debt payoff planner", section: "money" },
  { id: "splitcalc", emoji: "🧾", title: "Split Calculator", section: "money" },
  { id: "ratecalc", emoji: "💶", title: "Freelance Rate Calculator", section: "money" },
  { id: "subs", emoji: "🔁", title: "Subscription Tracker", section: "money" },
  { id: "savings", emoji: "🎯", title: "Savings Goal Planner", section: "money" },
  { id: "unitprice", emoji: "🛒", title: "Unit-Price Compare", section: "money" },
  { id: "discount", emoji: "🏷️", title: "Discount Calculator", section: "money" },
  { id: "vat", emoji: "🧮", title: "VAT Calculator", section: "money" },
  { id: "meetingcost", emoji: "💸", title: "Meeting Cost Calculator", section: "money" },
  { id: "loan", emoji: "🏠", title: "Loan & Mortgage Planner", section: "money" },
  { id: "fuel", emoji: "⛽", title: "Fuel Cost Calculator", section: "money" },
  { id: "paycheck", emoji: "💼", title: "Paycheck Lab", section: "money" },
  { id: "energy", emoji: "🔌", title: "Energy Cost Lab", section: "life" },
  { id: "password", emoji: "🔐", title: "Password lab", section: "life" },
  { id: "text", emoji: "✍️", title: "Text toolkit", section: "life" },
  { id: "contrast", emoji: "🎨", title: "Contrast & palette studio", section: "life" },
  { id: "statuswidget", emoji: "🟢", title: "Status widget", section: "life" },
  { id: "dataexport", emoji: "💾", title: "My data export", section: "life" },
  { id: "decision", emoji: "⚖️", title: "Decision maker", section: "life" },
  { id: "numberlab", emoji: "🔢", title: "Number Lab", section: "life" },
  { id: "baselab", emoji: "💾", title: "Base Lab", section: "life" },
  { id: "timedate", emoji: "📅", title: "Time & Date Calculator", section: "life" },
  { id: "bmi", emoji: "💪", title: "BMI & TDEE Coach", section: "life" },
  { id: "dltime", emoji: "⬇️", title: "Download Time Calculator", section: "life" },
  { id: "screenppi", emoji: "🖥️", title: "Screen & PPI Studio", section: "life" },
  { id: "stopwatch", emoji: "⏱️", title: "Stopwatch & Laps", section: "life" },
  { id: "breathing", emoji: "🌬️", title: "Breathing Coach", section: "life" },
  { id: "scheduled", emoji: "⏰", title: "Scheduled messages", section: "social" },
  { id: "guestbook", emoji: "📖", title: "Profile guestbook", section: "social" },
  { id: "mood", emoji: "🌈", title: "Mood status", section: "social" },
  { id: "polls", emoji: "📊", title: "Poll templates", section: "social" },
  { id: "birthdays", emoji: "🎂", title: "Birthday calendar", section: "social" },
  { id: "teampicker", emoji: "🧢", title: "Team Picker", section: "social" },
];

export default function PowerDesk() {
  const [section, setSection] = useState<string>("plan");
  // Favourite tools (1.95.0): pinned on this device; a chip jumps to the
  // tool's section and scrolls it into view.
  const [favIds, setFavIds] = useStored<string[]>("power.favs", []);
  const [pick, setPick] = useState("");
  const favs = TOOL_INDEX.filter((t) => favIds.includes(t.id));
  const jumpTo = (tool: (typeof TOOL_INDEX)[number]) => {
    setSection(tool.section);
    window.setTimeout(() => document.getElementById(tool.id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  return (
    <div className="min-h-dvh bg-bg text-txt">
      <header className="sticky top-0 z-20 border-b border-black/20 bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-3 sm:px-5">
          <a href="/" className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label="Back to Nexus"><ArrowLeft className="size-5" /></a>
          <Zap className="size-5 text-[#ffd400]" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-black">Power Desk</h1>
            <p className="truncate text-xs text-sub">Major tools that live on this device — no account data leaves it.</p>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2 sm:px-5" aria-label="Power Desk sections">
          {POWER_SECTIONS.map((s) => (
            <button key={s.id} onClick={() => setSection(s.id)} className={cn("shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold", section === s.id ? "bg-accent text-white" : "bg-side text-sub hover:text-txt")}>
              {s.label}
            </button>
          ))}
        </nav>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-1.5 px-3 pb-2.5 sm:px-5">
          <span className="text-xs font-bold text-sub">★ Favourites</span>
          {favs.map((t) => (
            <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-side py-1 pl-3 pr-1.5 text-xs font-semibold">
              <button type="button" onClick={() => jumpTo(t)} className="hover:text-accent">{t.emoji} {t.title}</button>
              <button type="button" onClick={() => setFavIds(toggleId(favIds, t.id))} aria-label={`Unpin ${t.title}`} className="grid size-5 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt">✕</button>
            </span>
          ))}
          {favs.length === 0 && <span className="text-xs text-sub">Pin the tools you reach for — they live here, on this device.</span>}
          <span className="ml-auto inline-flex items-center gap-1.5">
            <select value={pick} onChange={(e) => setPick(e.target.value)} className="max-w-44 rounded-full bg-side px-2.5 py-1.5 text-xs font-semibold text-txt" aria-label="Pick a tool to pin">
              <option value="">Pin a tool…</option>
              {TOOL_INDEX.filter((t) => !favIds.includes(t.id)).map((t) => (
                <option key={t.id} value={t.id}>{t.emoji} {t.title}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!pick}
              onClick={() => {
                if (pick) setFavIds(toggleId(favIds, pick));
                setPick("");
              }}
              className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
            >
              Pin
            </button>
          </span>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-4 px-3 py-4 sm:px-5">
        {section === "plan" && (<><KanbanTool /><MeetingTool /><EventTool /><PackingTool /><FlashcardsTool /><CountdownsTool /></>)}
        {section === "create" && (<><SetlistTool /><TempoTool /><KeyTool /><RolloutTool /><SongStructureTool /><PracticeTool /><AspectTool /></>)}
        {section === "money" && (<><BudgetTool /><HabitsTool /><FocusTool /><InvoiceTool /><DebtPayoffTool /><SplitCalculatorTool /><FreelanceRateTool /><SubscriptionTrackerTool /><SavingsGoalTool /><UnitPriceTool /><DiscountTool /><VatTool /><MeetingCostTool /><LoanPlannerTool /><FuelCostTool /><PaycheckLabTool /></>)}
        {section === "life" && (<><PasswordTool /><TextTool /><WorldClockTool /><ContrastTool /><StatusWidgetTool /><DataExportTool /><DecisionTool /><NumberLabTool /><BaseLabTool /><TimeDateTool /><BmiTdeeTool /><DownloadTimeTool /><ScreenPpiTool /><StopwatchTool /><BreathingTool /><EnergyCostTool /></>)}
        {section === "social" && (<><ScheduledTool /><GuestbookTool /><MoodTool /><PollTemplatesTool /><BirthdaysTool /><TeamPickerTool /></>)}
      </main>
    </div>
  );
}
