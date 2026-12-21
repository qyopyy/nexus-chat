"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Link2, MousePointerClick, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  forgetShortLink,
  generateShortCode,
  loadLocalShortLinks,
  mergeShortLinks,
  rememberShortLink,
  saveLocalShortLinks,
  shortLinkUrl,
  validateShortUrl,
  type LocalShortLink,
  type ShortLinkRow,
} from "@/lib/shortLinks";
import AppFrame from "./AppFrame";

async function authHeaders(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export default function LinkShortener({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const [input, setInput] = useState("");
  const [links, setLinks] = useState<LocalShortLink[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupPending, setSetupPending] = useState(false);
  const [signedIn, setSignedIn] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://nexusproject.cc");
  const linksRef = useRef<LocalShortLink[]>([]);
  linksRef.current = links;

  const store = useCallback((next: LocalShortLink[]) => {
    setLinks(next);
    saveLocalShortLinks(next);
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    const local = loadLocalShortLinks();
    setLinks(local);
    void (async () => {
      const headers = await authHeaders();
      if (!headers) {
        setSignedIn(false);
        return;
      }
      try {
        const res = await fetch("/api/short-links", { headers });
        if (res.status === 503) {
          setSetupPending(true);
          return;
        }
        if (!res.ok) return;
        const j = (await res.json()) as { links?: ShortLinkRow[] };
        if (Array.isArray(j.links)) store(mergeShortLinks(loadLocalShortLinks(), j.links));
      } catch {
        /* offline: the on-device history is already on screen */
      }
    })();
  }, [store]);

  async function copy(text: string, code: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(code);
    setTimeout(() => setCopied((c) => (c === code ? null : c)), 1600);
  }

  async function create() {
    const check = validateShortUrl(input);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const headers = await authHeaders();
      if (headers) {
        const res = await fetch("/api/short-links", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ url: check.url }),
        });
        if (res.ok) {
          const j = (await res.json()) as { link: ShortLinkRow };
          const entry: LocalShortLink = { code: j.link.code, url: j.link.url, clicks: j.link.clicks || 0, createdAt: Date.parse(j.link.created_at) || Date.now(), synced: true };
          store(rememberShortLink(linksRef.current, entry));
          setInput("");
          void copy(shortLinkUrl(entry.code, origin), entry.code);
          return;
        }
        if (res.status !== 503) {
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          setError(j?.error ?? "Couldn't create that short link. Try again.");
          return;
        }
        setSetupPending(true);
      } else {
        setSignedIn(false);
      }
      // Server table not applied yet (or signed out): keep the link on this
      // device so the work isn't lost; it starts redirecting once setup lands.
      const entry: LocalShortLink = { code: generateShortCode(), url: check.url, clicks: 0, createdAt: Date.now(), synced: false };
      store(rememberShortLink(linksRef.current, entry));
      setInput("");
      void copy(shortLinkUrl(entry.code, origin), entry.code);
    } catch {
      setError("Couldn't reach Nexus. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: LocalShortLink) {
    store(forgetShortLink(linksRef.current, entry.code));
    if (!entry.synced) return;
    const headers = await authHeaders();
    if (!headers) return;
    try {
      await fetch(`/api/short-links?code=${encodeURIComponent(entry.code)}`, { method: "DELETE", headers });
    } catch {
      /* already gone from this device; a failed server delete can be retried from another device */
    }
  }

  return (
    <AppFrame title="Link shortener" Icon={Link2} iconClass="text-[#38bdf8]" mobile={mobile} onBack={onBack}>
      <p className="text-sm text-sub">
        Turn any long link into a short <span className="font-semibold text-txt">nexusproject.cc/s/…</span> link you can share anywhere. Nexus counts its clicks for you.
      </p>
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-sub">Long link</span>
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void create();
            }}
            placeholder="https://drive.google.com/file/d/…"
            inputMode="url"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-input px-3 py-2.5 outline-none focus:border-accent"
          />
          <button onClick={() => void create()} disabled={busy || !input.trim()} className="shrink-0 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "…" : "Shorten"}
          </button>
        </div>
      </label>
      {error && <p className="rounded-xl bg-dnd/15 px-3 py-2 text-sm text-[#ff8a8c]">{error}</p>}
      {setupPending && (
        <p className="rounded-xl bg-[#ffd400]/10 px-3 py-2 text-sm text-[#ffd400]">
          Short links are saved on this device for now — they start redirecting as soon as the Nexus database update for short links is applied.
        </p>
      )}
      {!signedIn && <p className="rounded-xl bg-white/5 px-3 py-2 text-sm text-sub">You're signed out, so new links are kept on this device only. Sign in to sync them and count clicks.</p>}
      <div className="space-y-2">
        {links.length === 0 && <p className="rounded-xl bg-side px-3 py-4 text-center text-sm text-sub">No short links yet — paste one above.</p>}
        {links.map((l) => {
          const short = shortLinkUrl(l.code, origin);
          return (
            <div key={l.code} className="flex items-center gap-2 rounded-xl bg-side px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <button onClick={() => void copy(short, l.code)} className="block max-w-full truncate text-left text-sm font-semibold text-accent" title={short}>
                  {short.replace(/^https?:\/\//, "")}
                </button>
                <span className="block truncate text-xs text-sub" title={l.url}>
                  {l.url}
                </span>
              </div>
              <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-sub" title="Clicks">
                <MousePointerClick className="size-3.5" /> {l.synced ? l.clicks : "—"}
              </span>
              {!l.synced && <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-sub">This device</span>}
              <button onClick={() => void copy(short, l.code)} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-hover" aria-label={`Copy ${short}`}>
                {copied === l.code ? <Check className="size-4 text-online" /> : <Copy className="size-4" />}
              </button>
              <button onClick={() => void remove(l)} className="grid size-9 shrink-0 place-items-center rounded-full text-dnd hover:bg-hover" aria-label="Delete short link">
                <Trash2 className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </AppFrame>
  );
}
