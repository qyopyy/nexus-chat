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

export const POWER_SECTIONS = [
  { id: "plan", label: "Plan & organise", tools: ["kanban", "meeting", "event", "packing", "flashcards", "countdowns"] },
  { id: "create", label: "Create & perform", tools: ["setlist", "tempo", "key", "rollout", "songstructure", "practice", "aspect"] },
  { id: "money", label: "Money & focus", tools: ["budget", "habits", "focus", "invoice", "debtpayoff", "splitcalc", "ratecalc", "subs", "savings", "unitprice", "discount", "vat", "meetingcost"] },
  { id: "life", label: "Everyday", tools: ["password", "text", "worldclock", "contrast", "statuswidget", "dataexport", "decision", "numberlab", "baselab", "timedate"] },
  { id: "social", label: "Chat & people", tools: ["scheduled", "guestbook", "mood", "polls", "birthdays", "teampicker"] },
] as const;

export default function PowerDesk() {
  const [section, setSection] = useState<string>("plan");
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
      </header>
      <main className="mx-auto grid max-w-6xl gap-4 px-3 py-4 sm:px-5">
        {section === "plan" && (<><KanbanTool /><MeetingTool /><EventTool /><PackingTool /><FlashcardsTool /><CountdownsTool /></>)}
        {section === "create" && (<><SetlistTool /><TempoTool /><KeyTool /><RolloutTool /><SongStructureTool /><PracticeTool /><AspectTool /></>)}
        {section === "money" && (<><BudgetTool /><HabitsTool /><FocusTool /><InvoiceTool /><DebtPayoffTool /><SplitCalculatorTool /><FreelanceRateTool /><SubscriptionTrackerTool /><SavingsGoalTool /><UnitPriceTool /><DiscountTool /><VatTool /><MeetingCostTool /></>)}
        {section === "life" && (<><PasswordTool /><TextTool /><WorldClockTool /><ContrastTool /><StatusWidgetTool /><DataExportTool /><DecisionTool /><NumberLabTool /><BaseLabTool /><TimeDateTool /></>)}
        {section === "social" && (<><ScheduledTool /><GuestbookTool /><MoodTool /><PollTemplatesTool /><BirthdaysTool /><TeamPickerTool /></>)}
      </main>
    </div>
  );
}
