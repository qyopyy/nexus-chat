"use client";

import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { setPref, usePrefs } from "@/lib/prefs";
import { MESSAGE_ACTIONS, moveMessageAction, sanitizeMessageActionOrder } from "@/lib/messageActions";
import { cn } from "@/lib/utils";

/**
 * Settings → Chat → "Customize message actions": reorder the entries of
 * the message long-press menu. The order persists on this device in the
 * prefs store (messageActionOrder). Report and Delete always stay at the
 * bottom of the menu in their own group and are not listed here.
 */
export default function MessageActionsEditor() {
  const stored = usePrefs((s) => s.messageActionOrder);
  const order = sanitizeMessageActionOrder(stored);
  const isDefault = stored.length === 0;

  return (
    <div className="py-3">
      <div className="mb-1 text-sm font-medium">Customize message actions</div>
      <p className="mb-2 text-sm text-sub">
        Choose the order of the menu that opens when you long-press a message. Actions that don't apply to a message (like Translate on a photo) are skipped automatically. Report and Delete always stay at the bottom.
      </p>
      <div className="overflow-hidden rounded-xl ring-1 ring-line">
        {order.map((id, i) => {
          const action = MESSAGE_ACTIONS.find((a) => a.id === id)!;
          return (
            <div key={id} className={cn("flex items-center gap-2 bg-side/60 px-3 py-2", i > 0 && "border-t border-line/60")}>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{action.label}</span>
              <button
                type="button"
                aria-label={`Move ${action.label} up`}
                disabled={i === 0}
                onClick={() => setPref("messageActionOrder", moveMessageAction(order, id, -1))}
                className="grid size-8 place-items-center rounded-lg bg-white/5 transition active:scale-95 disabled:opacity-30"
              >
                <ArrowUp className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`Move ${action.label} down`}
                disabled={i === order.length - 1}
                onClick={() => setPref("messageActionOrder", moveMessageAction(order, id, 1))}
                className="grid size-8 place-items-center rounded-lg bg-white/5 transition active:scale-95 disabled:opacity-30"
              >
                <ArrowDown className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        disabled={isDefault}
        onClick={() => setPref("messageActionOrder", [])}
        className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-side px-3 py-1.5 text-xs font-bold transition active:scale-95 disabled:opacity-40"
      >
        <RotateCcw className="size-3.5" /> Reset to default order
      </button>
    </div>
  );
}
