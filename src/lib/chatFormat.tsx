"use client";

/**
 * Rich message body renderer — Discord-style markup + Nexus extras.
 *
 * Parsing lives in ./chatMarkup (pure, unit-tested). Everything renders as
 * React elements whose children are plain strings, so message text is always
 * escaped by React and never injected as HTML; the only hrefs come from the
 * parser, which only produces http(s) URLs.
 *
 * **bold**  *italic*  __underline__  ~~strike~~  `code`  ||spoiler||
 * ``` fenced code blocks ```   > blockquotes   [label](https://link)
 * {c:#hex|name}colored{/c}   {rainbow}…{/rainbow}   {ghost}…{/ghost}
 * {v:30}vanishes 30s after send{/v}   (also {v:5m} {v:1h})
 */

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { usePrefs } from "./prefs";
import { linkRisk, shouldAsk, warningText } from "./linkSafety";
import { shortenUrlForDisplay } from "./linkDisplay";
import { cn } from "./utils";
import { CustomEmojiImg } from "@/components/ui/CustomEmoji";
import { NAMED, parseBlocks, tokenize, type Block, type Token } from "./chatMarkup";

export { parseVanishSecs, wrapSelection } from "./chatMarkup";

function Spoiler({ children }: { children: ReactNode }) {
  const auto = usePrefs((s) => s.spoilersAutoReveal);
  const [shown, setShown] = useState(false);
  const open = auto || shown;
  return (
    <span
      role={open ? undefined : "button"}
      tabIndex={open ? undefined : 0}
      onClick={(e) => (e.stopPropagation(), setShown(true))}
      onKeyDown={(e) => e.key === "Enter" && setShown(true)}
      className={cn("rounded px-0.5 transition", open ? "bg-white/10" : "cursor-pointer bg-black text-transparent select-none hover:bg-black/80 [&_*]:invisible")}
      title={open ? undefined : "Spoiler — click to reveal"}
    >
      {children}
    </span>
  );
}

function Vanish({ secs, createdAt, children }: { secs: number; createdAt?: string; children: ReactNode }) {
  const end = useMemo(() => {
    const base = createdAt ? new Date(createdAt).getTime() : Date.now();
    return base + secs * 1000;
  }, [createdAt, secs]);
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => setLeft(Math.max(0, end - Date.now())), 250);
    return () => clearInterval(t);
  }, [end, left]);
  if (left <= 0) {
    return <span className="italic text-sub/70">··· vanished</span>;
  }
  const s = Math.ceil(left / 1000);
  const label = s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
  return (
    <span className="rounded bg-accent/15 px-0.5 ring-1 ring-accent/30" title={`Disappears in ${label}`}>
      {children}
      <span className="ml-1 align-middle text-[10px] font-bold text-accent/80">{label}</span>
    </span>
  );
}

function Rainbow({ children }: { children: ReactNode }) {
  return (
    <span
      className="bg-[linear-gradient(90deg,#ef4444,#eab308,#22c55e,#3b82f6,#a855f7,#ec4899)] bg-clip-text font-semibold text-transparent"
      style={{ backgroundSize: "200% 100%", animation: "nexus-rainbow 3s linear infinite" }}
    >
      {children}
    </span>
  );
}

function Ghost({ children }: { children: ReactNode }) {
  return <span className="text-sub/35 transition hover:text-txt">{children}</span>;
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="relative my-1 block overflow-hidden rounded-lg bg-black/35 ring-1 ring-white/10">
      {!!lang && <span className="block px-3 pt-1.5 text-[10px] font-bold tracking-wider text-sub uppercase">{lang}</span>}
      <button
        type="button"
        aria-label="Copy code"
        title="Copy code"
        onClick={(e) => {
          e.stopPropagation();
          void navigator.clipboard?.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md bg-white/10 text-sub transition hover:bg-white/20 hover:text-txt"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
      <code className="block overflow-x-auto px-3 py-2 font-mono text-[13px] leading-relaxed whitespace-pre">{code}</code>
    </span>
  );
}

function QuoteBlock({ children }: { children: ReactNode }) {
  return (
    <span className="my-0.5 flex gap-2">
      <span aria-hidden className="w-[3px] shrink-0 rounded-full bg-current opacity-30" />
      <span className="min-w-0 flex-1 opacity-90">{children}</span>
    </span>
  );
}

function SafeLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(e) => {
        const risk = linkRisk(href);
        if (shouldAsk(risk, usePrefs.getState().askBeforeLinks) && !window.confirm(warningText(href, risk))) e.preventDefault();
      }}
      title={href}
      className="text-[#6ab7ff] underline-offset-2 [overflow-wrap:anywhere] hover:underline"
    >
      {children}
    </a>
  );
}

function renderTokens(tokens: Token[], keyBase: string, createdAt?: string): ReactNode[] {
  return tokens.map((tok, i) => {
    const k = `${keyBase}.${i}`;
    switch (tok.t) {
      case "text":
        return <span key={k}>{tok.v}</span>;
      case "link":
        return (
          <SafeLink key={k} href={tok.href}>
            {shortenUrlForDisplay(tok.href)}
          </SafeLink>
        );
      case "mdlink":
        return <SafeLink key={k} href={tok.href}>{renderTokens(tok.kids, k, createdAt)}</SafeLink>;
      case "bold":
        return (
          <strong key={k} className="font-bold">
            {renderTokens(tok.kids, k, createdAt)}
          </strong>
        );
      case "italic":
        return <em key={k}>{renderTokens(tok.kids, k, createdAt)}</em>;
      case "under":
        return (
          <span key={k} className="underline underline-offset-2">
            {renderTokens(tok.kids, k, createdAt)}
          </span>
        );
      case "strike":
        return (
          <span key={k} className="line-through opacity-80">
            {renderTokens(tok.kids, k, createdAt)}
          </span>
        );
      case "spoiler":
        return <Spoiler key={k}>{renderTokens(tok.kids, k, createdAt)}</Spoiler>;
      case "code":
        return (
          <code key={k} className="rounded bg-black/30 px-1 py-0.5 font-mono text-[0.9em] [overflow-wrap:anywhere]">
            {renderTokens(tok.kids, k, createdAt)}
          </code>
        );
      case "color":
        return (
          <span key={k} style={{ color: tok.color }} className="font-semibold">
            {renderTokens(tok.kids, k, createdAt)}
          </span>
        );
      case "rainbow":
        return <Rainbow key={k}>{renderTokens(tok.kids, k, createdAt)}</Rainbow>;
      case "ghost":
        return <Ghost key={k}>{renderTokens(tok.kids, k, createdAt)}</Ghost>;
      case "emoji":
        return <CustomEmojiImg key={k} id={tok.id} name={tok.name} big={tok.big} />;
      case "vanish":
        return (
          <Vanish key={k} secs={tok.secs} createdAt={createdAt}>
            {renderTokens(tok.kids, k, createdAt)}
          </Vanish>
        );
      default:
        return null;
    }
  });
}

function renderBlock(block: Block, key: string, createdAt?: string): ReactNode {
  switch (block.t) {
    case "codeblock":
      return <CodeBlock key={key} code={block.code} lang={block.lang || undefined} />;
    case "quote":
      return <QuoteBlock key={key}>{renderTokens(tokenize(block.text), key, createdAt)}</QuoteBlock>;
    default:
      return <Fragment key={key}>{renderTokens(tokenize(block.text), key, createdAt)}</Fragment>;
  }
}

/** Rich message body — Discord-like markup + code blocks, quotes, colored / vanishing spans. */
export function FormattedText({ text, createdAt }: { text: string; createdAt?: string }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  const single = blocks.length === 1 && blocks[0].t === "flow" ? blocks[0] : null;
  const flowTokens = useMemo(() => {
    if (!single) return null;
    const toks = tokenize(single.text);
    // emoji-only messages (up to 12 custom emojis) render jumbo, like unicode emoji do
    const emojis = toks.filter((t) => t.t === "emoji");
    if (emojis.length && emojis.length <= 12 && toks.every((t) => t.t === "emoji" || (t.t === "text" && !t.v.trim())))
      return toks.map((t) => (t.t === "emoji" ? { ...t, big: true } : t));
    return toks;
  }, [single]);
  if (single && flowTokens) return <>{renderTokens(flowTokens, "r", createdAt)}</>;
  return <>{blocks.map((b, i) => renderBlock(b, `b${i}`, createdAt))}</>;
}

export const FORMAT_COLORS = [
  { id: "pink", label: "Pink", hex: NAMED.pink },
  { id: "purple", label: "Purple", hex: NAMED.purple },
  { id: "red", label: "Red", hex: NAMED.red },
  { id: "orange", label: "Orange", hex: NAMED.orange },
  { id: "yellow", label: "Yellow", hex: NAMED.yellow },
  { id: "green", label: "Green", hex: NAMED.green },
  { id: "cyan", label: "Cyan", hex: NAMED.cyan },
  { id: "blue", label: "Blue", hex: NAMED.blue },
  { id: "white", label: "White", hex: NAMED.white },
];

export const VANISH_PICKS: { secs: string; label: string }[] = [
  { secs: "10s", label: "10 seconds" },
  { secs: "30s", label: "30 seconds" },
  { secs: "1m", label: "1 minute" },
  { secs: "5m", label: "5 minutes" },
  { secs: "1h", label: "1 hour" },
  { secs: "1d", label: "1 day" },
];

/** One-line syntax hint shown under the formatting toolbars. */
export const FORMAT_HINT = "**bold** · *italic* · __underline__ · ~~strike~~ · `code` · ||spoiler|| · > quote · ``` code block · [text](link)";
