"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Gavel, Plus, ShieldAlert, Trash2, X } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { listWorks, type ShieldWork } from "@/lib/shield";
import { SHIELD_PLATFORMS } from "@/lib/shieldPro";
import { loadContact } from "@/lib/takedown";
import { CLAIM_STATUSES, claimState, counterNoticeText, counterProblems, newClaim, saveClaims, summarizeClaims, type ClaimStatus, type ShieldClaim } from "@/lib/shieldClaims";
import { deleteServerClaim, insertServerClaim, syncClaims, updateServerClaim } from "@/lib/shieldClaimsServer";
import { cn } from "@/lib/utils";
import Button from "@/components/ui/Button";

const inp = "w-full min-w-0 rounded-lg border border-line bg-transparent px-2.5 py-2 text-sm outline-none focus:border-accent";
const PLATFORM_OPTIONS = [...SHIELD_PLATFORMS.map((p) => ({ id: p.id, name: p.name })), { id: "other", name: "Other platform" }];

/**
 * Claim defense (1.74.0) — claims filed AGAINST your own songs: log them,
 * watch the response deadline, and generate a DMCA counter-notice from the
 * song's Shield record. Since 1.74.1 claims persist in the shield_claims
 * server table and sync to the account (device-local claims from 1.74.0
 * are imported once, on first load); if the server can't be reached the
 * panel falls back to the device-local copy and says so. Nexus prepares
 * documents, the user sends them — nothing is filed automatically.
 */
export default function ClaimDefense() {
  const me = useApp((s) => s.userId);
  const [claims, setClaims] = useState<ShieldClaim[]>([]);
  const [synced, setSynced] = useState(true);
  const [works, setWorks] = useState<ShieldWork[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<ShieldClaim>(() => newClaim());
  const [counterFor, setCounterFor] = useState<string | null>(null);
  const [signature, setSignature] = useState("");

  useEffect(() => {
    let live = true;
    void syncClaims().then((r) => {
      if (!live) return;
      setClaims(r.claims);
      setSynced(r.synced);
    });
    void listWorks().then((w) => setWorks(w.filter((x) => x.owner_id === me)));
    return () => {
      live = false;
    };
  }, [me]);

  const storeLocal = (next: ShieldClaim[]) => {
    setClaims(next);
    saveClaims(next);
  };
  const patch = async (id: string, p: Partial<ShieldClaim>) => {
    const cur = claims.find((c) => c.id === id);
    if (!cur) return;
    const next = { ...cur, ...p, updatedAt: new Date().toISOString() };
    if (synced) {
      if (!(await updateServerClaim(next))) return; // error already toasted; keep the old state
      setClaims(claims.map((c) => (c.id === id ? next : c)));
    } else {
      storeLocal(claims.map((c) => (c.id === id ? next : c)));
    }
  };
  const removeClaim = async (id: string) => {
    if (synced) {
      if (!(await deleteServerClaim(id))) return;
      setClaims(claims.filter((x) => x.id !== id));
    } else {
      storeLocal(claims.filter((x) => x.id !== id));
    }
  };
  const sum = useMemo(() => summarizeClaims(claims), [claims]);

  const addClaim = async () => {
    if (!draft.workTitle.trim()) return toast("Pick one of your songs (or type its title)", "error");
    if (!draft.claimant.trim()) return toast("Who filed the claim? (label, distributor, person…)", "error");
    const claim = { ...draft, workTitle: draft.workTitle.trim(), updatedAt: new Date().toISOString() };
    if (synced) {
      const saved = await insertServerClaim(claim);
      if (!saved) return; // error already toasted; keep the form open so nothing is lost
      setClaims([saved, ...claims]);
    } else {
      storeLocal([claim, ...claims]);
    }
    setDraft(newClaim());
    setAdding(false);
    toast("Claim logged — the deadline clock is running", "success");
  };

  const pickWork = (id: string) => {
    const w = works.find((x) => x.id === id);
    setDraft((d) => ({ ...d, workId: w ? w.id : null, workTitle: w?.title ?? d.workTitle, workArtist: w?.artist ?? d.workArtist, isrc: w?.isrc ?? null }));
  };

  return (
    <div className="rounded-3xl border border-line/70 bg-side p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-10 place-items-center rounded-xl bg-dnd/15 text-dnd">
          <Gavel className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">Claim defense</div>
          <div className="text-xs text-sub">
            {claims.length === 0 ? "Claims and strikes against your own songs — logged here, answered in time." : `${sum.open} open · ${sum.urgent} urgent · ${sum.restored} restored`}
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setAdding((v) => !v)}>
          {adding ? <X className="size-4" /> : <Plus className="size-4" />} Log a claim
        </Button>
      </div>
      <p className="mt-2 text-xs text-sub">
        Someone claimed <b>your</b> song — a Content ID match, a strike, a wrongful takedown? Log it here: Nexus tracks the response deadline and writes your counter-notice from the song&apos;s Shield
        record (fingerprint, seal, ISRC). <b>You send the counter-notice to the platform yourself</b> — Nexus never files anything in your name.{" "}
        {synced ? "Claims sync to your Nexus account, so they're here on every device you sign in on." : "Couldn't reach the server, so for now claims are stored on this device only — they'll sync on a later visit."}
      </p>

      {adding && (
        <div className="mt-3 grid gap-2 rounded-2xl bg-black/20 p-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs text-sub">Your song</span>
            <select className={inp} value={draft.workId ?? ""} onChange={(e) => (e.target.value ? pickWork(e.target.value) : setDraft((d) => ({ ...d, workId: null })))}>
              <option value="" className="bg-side">Not a protected song / type it below</option>
              {works.map((w) => (
                <option key={w.id} value={w.id} className="bg-side">
                  {w.title}
                  {w.artist ? ` — ${w.artist}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Song title</span>
            <input className={inp} value={draft.workTitle} onChange={(e) => setDraft((d) => ({ ...d, workTitle: e.target.value }))} placeholder="Song title" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Platform</span>
            <select
              className={inp}
              value={draft.platform}
              onChange={(e) => {
                const p = PLATFORM_OPTIONS.find((x) => x.id === e.target.value)!;
                setDraft((d) => ({ ...d, platform: p.id, platformLabel: p.name }));
              }}
            >
              {PLATFORM_OPTIONS.map((p) => (
                <option key={p.id} value={p.id} className="bg-side">
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Who claimed it?</span>
            <input className={inp} value={draft.claimant} onChange={(e) => setDraft((d) => ({ ...d, claimant: e.target.value }))} placeholder="Label, distributor, claimant name…" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Link to your claimed / removed content</span>
            <input className={inp} value={draft.url} onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))} placeholder="https://…" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Notice received</span>
            <input type="date" className={cn(inp, "[color-scheme:dark]")} value={draft.receivedAt} onChange={(e) => setDraft((d) => ({ ...d, receivedAt: e.target.value }))} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Deadline in the notice (optional)</span>
            <input type="date" className={cn(inp, "[color-scheme:dark]")} value={draft.deadline ?? ""} onChange={(e) => setDraft((d) => ({ ...d, deadline: e.target.value || null }))} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs text-sub">What does the claim say?</span>
            <textarea className={inp} rows={2} value={draft.reason} onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))} placeholder="e.g. Content ID matched my own master to a label's catalog" />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" onClick={addClaim}>Save claim</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {claims.length > 0 && (
        <div className="mt-3 space-y-2">
          {claims.map((c) => {
            const st = claimState(c);
            const work = works.find((w) => w.id === c.workId);
            return (
              <div key={c.id} className={cn("rounded-2xl bg-black/20 p-3", (st.urgency === "overdue" || st.urgency === "soon") && "ring-1 ring-dnd/50")}>
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldAlert className={cn("size-4 shrink-0", st.urgency === "overdue" ? "text-dnd" : "text-idle")} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.workTitle}</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold">{c.platformLabel}</span>
                  <span className={cn("text-xs font-bold", st.urgency === "overdue" ? "text-dnd" : st.urgency === "soon" ? "text-idle" : "text-sub")}>{st.label}</span>
                </div>
                <div className="mt-1 text-xs text-sub">
                  Claimed by {c.claimant || "—"} · received {c.receivedAt}
                  {c.reason ? ` · ${c.reason}` : ""}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select value={c.status} onChange={(e) => patch(c.id, { status: e.target.value as ClaimStatus })} className="rounded-full bg-hover px-2.5 py-1.5 text-xs font-semibold outline-none">
                    {CLAIM_STATUSES.map((s) => (
                      <option key={s.id} value={s.id} className="bg-side">
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="secondary" onClick={() => setCounterFor(counterFor === c.id ? null : c.id)}>
                    <Gavel className="size-3.5" /> Counter-notice
                  </Button>
                  {c.url && (
                    <a href={c.url} target="_blank" rel="noreferrer noopener" className="text-xs font-semibold text-accent">
                      Open claimed content
                    </a>
                  )}
                  <button onClick={() => confirm(`Delete this claim record?`) && void removeClaim(c.id)} className="ml-auto grid size-7 place-items-center rounded text-sub hover:text-dnd" aria-label="Delete claim">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                {counterFor === c.id && <CounterForm claim={c} work={work} signature={signature} setSignature={setSignature} onSent={() => patch(c.id, { status: "counter_sent" })} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CounterForm({ claim, work, signature, setSignature, onSent }: { claim: ShieldClaim; work?: ShieldWork; signature: string; setSignature: (s: string) => void; onSent: () => void }) {
  const contact = useMemo(loadContact, []);
  const text = useMemo(
    () =>
      counterNoticeText(
        claim,
        {
          title: claim.workTitle,
          artist: claim.workArtist || work?.artist,
          isrc: claim.isrc ?? work?.isrc,
          upc: work?.upc,
          registeredAt: work?.created_at,
          seal: work?.meta_seal,
          sealedAt: work?.sealed_at,
        },
        contact,
        signature,
      ),
    [claim, work, contact, signature],
  );
  const problems = counterProblems(claim, contact, signature);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Counter-notice copied — paste it into the platform's form or email", "success");
    } catch {
      toast(text, "info");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `Counter-notice — ${claim.workTitle.replace(/[\\/:*?"<>|]+/g, "")}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  return (
    <div className="mt-3 rounded-xl bg-black/30 p-3">
      <div className="text-sm font-semibold">Counter-notice (DMCA §512(g))</div>
      <p className="mt-0.5 text-xs text-sub">
        Pre-filled from {work ? "this song's Shield record" : "the claim"} and your saved takedown contact details. Read it, sign it, then send it to {claim.platformLabel} yourself — through the
        dispute / counter-notice form in the claim email, or to the platform&apos;s copyright agent.
      </p>
      {!work && <p className="mt-1 text-xs text-idle">This claim isn&apos;t linked to a protected song, so the Shield registration evidence can&apos;t be cited. Protect the song in Shield 360 for the strongest counter-notice.</p>}
      <label className="mt-2 block">
        <span className="mb-1 block text-xs text-sub">Signature — type your full legal name</span>
        <input className={inp} value={signature} onChange={(e) => setSignature(e.target.value)} placeholder={contact.name || "Your full name"} />
      </label>
      {problems.length > 0 ? (
        <p className="mt-2 text-xs text-idle">Still needed: {problems.join(" · ")}. Contact details come from the Takedown tool — fill them in there once and they&apos;re reused here.</p>
      ) : (
        <>
          <pre className="mt-2 max-h-64 overflow-y-auto rounded-lg bg-black/40 p-3 text-[11px] leading-relaxed whitespace-pre-wrap">{text}</pre>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void copy()}>
              <Copy className="size-3.5" /> Copy notice
            </Button>
            <Button size="sm" variant="secondary" onClick={download}>
              <Download className="size-3.5" /> Download .txt
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onSent();
                toast("Marked as sent — if the claimant doesn't sue within the platform's window, the content is restored", "success");
              }}
            >
              I sent it — mark counter sent
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
