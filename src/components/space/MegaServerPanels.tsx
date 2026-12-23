"use client";

import { useMemo, useState } from "react";
import { ClipboardCopy, Download, LayoutTemplate, Link2, Plus, Trash2 } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { createChannel } from "@/lib/data";
import {
  ROLE_COLOR_PRESETS,
  captureTemplate,
  loadQuestions,
  loadTemplates,
  missingRequiredAnswers,
  normaliseQuestions,
  parseTemplateCode,
  readableTextOn,
  saveQuestions,
  saveTemplates,
  summariseInvites,
  templateCode,
  templatePlan,
  type JoinQuestion,
  type ServerTemplate,
} from "@/lib/megaServer";
import type { Conversation, SpaceInvite } from "@/lib/types";
import { cn } from "@/lib/utils";

/* ── server templates (device-local) ───────────────────────────────── */

/** Stable fallback for selectors — a fresh [] per call loops useSyncExternalStore (React #185). */
const NO_CHANNELS: Conversation[] = [];

export function ServerTemplatesPanel({ spaceId, staff }: { spaceId: string; staff: boolean }) {
  const channels = useApp((s) => s.channels[spaceId] ?? NO_CHANNELS);
  const space = useApp((s) => s.spaces.find((x) => x.id === spaceId));
  const [templates, setTemplates] = useState<ServerTemplate[]>(() => loadTemplates());
  const [importCode, setImportCode] = useState("");
  const [busy, setBusy] = useState(false);

  const persist = (next: ServerTemplate[]) => {
    setTemplates(next);
    saveTemplates(next);
  };

  const capture = () => {
    if (!channels.length) return toast("This server has no channels to capture yet", "error");
    const tpl = captureTemplate(
      `${space?.name ?? "Server"} layout`,
      channels.map((c) => ({ name: c.name ?? "channel", kind: c.kind === "voice" ? "voice" : "text", topic: c.topic, slowmode: c.slowmode ?? 0 })),
      Date.now(),
    );
    persist([tpl, ...templates]);
    toast("Template saved on this device", "success");
  };

  const apply = async (tpl: ServerTemplate) => {
    const plan = templatePlan(tpl, channels);
    if (!plan.length) return toast("Every channel in this template already exists here", "info");
    if (!confirm(`Create ${plan.length} channel${plan.length === 1 ? "" : "s"} from “${tpl.name}”?`)) return;
    setBusy(true);
    for (const c of plan) {
      await createChannel(spaceId, c.name, c.kind === "voice" ? "voice" : "text", { topic: c.topic ?? undefined });
    }
    setBusy(false);
    toast(`Template applied — ${plan.length} channel${plan.length === 1 ? "" : "s"} created`, "success");
  };

  const doImport = () => {
    const tpl = parseTemplateCode(importCode, Date.now());
    if (!tpl) return toast("That doesn't look like a Nexus template code", "error");
    persist([tpl, ...templates]);
    setImportCode("");
    toast("Template imported to this device", "success");
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-sub">
        Save this server&apos;s channel layout as a template, share it as a text code, and apply it to any server you staff. Templates live on this device only.
      </p>
      {staff && (
        <button onClick={capture} className="flex w-full items-center justify-center gap-2 rounded-full bg-accent py-2 text-sm font-bold text-white">
          <LayoutTemplate className="size-4" /> Save current layout as a template
        </button>
      )}
      <div className="space-y-2">
        {templates.length === 0 && <p className="text-sm text-sub">No templates on this device yet.</p>}
        {templates.map((t) => (
          <div key={t.id} className="rounded-2xl bg-side p-3">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-semibold">{t.name}</span>
              <span className="text-[11px] text-sub">{t.channels.length} channels</span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs text-sub">{t.channels.map((c) => `${c.kind === "voice" ? "🔊" : "#"}${c.name}`).join("  ")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {staff && (
                <button disabled={busy} onClick={() => void apply(t)} className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-white disabled:opacity-40">
                  <Download className="mr-1 inline size-3" /> Apply here
                </button>
              )}
              <button
                onClick={() => void navigator.clipboard?.writeText(templateCode(t)).then(() => toast("Template code copied", "success"), () => toast("Couldn't copy", "error"))}
                className="rounded-full bg-hover px-3 py-1 text-xs font-bold"
              >
                <ClipboardCopy className="mr-1 inline size-3" /> Copy code
              </button>
              <button onClick={() => persist(templates.filter((x) => x.id !== t.id))} className="rounded-full bg-hover px-3 py-1 text-xs font-bold text-dnd">
                <Trash2 className="mr-1 inline size-3" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-2xl bg-side p-3">
        <div className="text-xs font-bold tracking-wide text-sub uppercase">Import a template code</div>
        <textarea value={importCode} onChange={(e) => setImportCode(e.target.value)} placeholder="NXTPL1.…" className="min-h-16 w-full rounded-lg bg-rail px-3 py-2 font-mono text-xs outline-none" />
        <button onClick={doImport} disabled={!importCode.trim()} className="w-full rounded-full bg-accent py-2 text-sm font-bold text-white disabled:opacity-40">
          Import template
        </button>
      </div>
    </div>
  );
}

/* ── invite stats strip (for the Invites tab) ──────────────────────── */

export function InviteStatsBar({ invites }: { invites: SpaceInvite[] }) {
  const s = useMemo(() => summariseInvites(invites, Date.now()), [invites]);
  if (!invites.length) return null;
  return (
    <div className="mb-3 grid grid-cols-4 gap-2 text-center">
      {[
        [`${s.total}`, "custom invites"],
        [`${s.totalUses}`, "total joins"],
        [`${s.expiringSoon}`, "expire ≤ 24h"],
        [`${s.exhausted}`, "used up"],
      ].map(([v, l]) => (
        <div key={l} className="rounded-xl bg-side px-1 py-2">
          <div className="flex items-center justify-center gap-1 text-base font-black">
            <Link2 className="size-3.5 text-sub" /> {v}
          </div>
          <div className="text-[10px] font-bold tracking-wide text-sub uppercase">{l}</div>
        </div>
      ))}
    </div>
  );
}

/* ── role colour swatches (for the Roles tab) ──────────────────────── */

export function RoleColorSwatches({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {ROLE_COLOR_PRESETS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Role colour ${c}`}
          onClick={() => onChange(c)}
          className={cn("size-6 rounded-full ring-2 ring-offset-1 ring-offset-transparent", value.toLowerCase() === c.toLowerCase() ? "ring-white" : "ring-transparent")}
          style={{ background: c }}
        />
      ))}
      <span className="ml-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold" style={{ background: value, color: readableTextOn(value) }}>
        Aa preview
      </span>
    </div>
  );
}

/* ── join questions (device-local draft, for Onboarding) ───────────── */

export function JoinQuestionsPanel({ spaceId, staff }: { spaceId: string; staff: boolean }) {
  const [questions, setQuestions] = useState<JoinQuestion[]>(() => loadQuestions(spaceId));
  const [draft, setDraft] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const persist = (next: JoinQuestion[]) => {
    const clean = normaliseQuestions(next);
    setQuestions(clean);
    saveQuestions(spaceId, clean);
  };

  const missing = missingRequiredAnswers(questions, answers);

  return (
    <div className="space-y-2 rounded-2xl bg-side p-3">
      <div className="text-xs font-bold tracking-wide text-sub uppercase">Join questions</div>
      <p className="text-[11px] text-sub">
        Draft questions for new members. Saved on this device only — Nexus servers don&apos;t collect answers yet, so treat this as your copy-ready draft and a preview of the form.
      </p>
      <div className="space-y-1.5">
        {questions.map((q) => (
          <div key={q.id} className="rounded-lg bg-rail/60 px-2 py-1.5">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-sm">{q.q}</span>
              {staff && (
                <>
                  <button onClick={() => persist(questions.map((x) => (x.id === q.id ? { ...x, required: !x.required } : x)))} className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", q.required ? "bg-idle/25 text-idle" : "bg-hover text-sub")}>
                    {q.required ? "Required" : "Optional"}
                  </button>
                  <button onClick={() => persist(questions.filter((x) => x.id !== q.id))} className="text-dnd" aria-label="Remove question">
                    <Trash2 className="size-3.5" />
                  </button>
                </>
              )}
            </div>
            <input
              value={answers[q.id] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
              placeholder="Preview answer…"
              className="mt-1.5 w-full rounded-md bg-rail px-2 py-1 text-xs outline-none"
            />
          </div>
        ))}
        {questions.length === 0 && <p className="text-xs text-sub">No questions yet.</p>}
      </div>
      {staff && questions.length < 5 && (
        <div className="flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask something…" maxLength={200} className="min-w-0 flex-1 rounded-lg bg-rail px-3 py-2 text-sm outline-none" />
          <button
            onClick={() => {
              if (!draft.trim()) return;
              persist([...questions, { id: `q-${Date.now().toString(36)}`, q: draft, required: false }]);
              setDraft("");
            }}
            className="flex items-center gap-1 rounded-full bg-accent px-3 py-2 text-xs font-bold text-white"
          >
            <Plus className="size-3.5" /> Add
          </button>
        </div>
      )}
      {questions.length > 0 && (
        <p className={cn("text-[11px] font-semibold", missing.length ? "text-idle" : "text-ok")}>
          {missing.length ? `Preview: ${missing.length} required answer${missing.length === 1 ? "" : "s"} still missing.` : "Preview: the form validates — all required answers are filled."}
        </p>
      )}
    </div>
  );
}
