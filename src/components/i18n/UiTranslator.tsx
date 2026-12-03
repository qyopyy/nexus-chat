"use client";
// Walks the screen and translates interface text that was not written with useT().
// Message bodies, names, and anything marked data-i18n-skip stay as the person wrote them.
import { useEffect } from "react";
import { uiPhrase } from "@/lib/i18n/core";
import { notePhrase } from "@/lib/i18n/auto";
import { useLang } from "@/lib/i18n/store";

const SKIP = "input, textarea, select, script, style, code, pre, [data-i18n-skip], .msg-text, .sensitive";
const original = new WeakMap<Text, string>();

function skipped(node: Node): boolean {
  const el = node.parentElement;
  return !el || !!el.closest(SKIP);
}

function paint(node: Text, lang: string, dict: Record<string, string>, values: Set<string>) {
  if (skipped(node)) return;
  const current = node.nodeValue ?? "";
  const stored = original.get(node);
  if (stored && stored.trim() !== current.trim()) {
    const prev = dict[stored.trim()];
    if (!(prev && current.trim() === prev)) original.set(node, current);
  }
  const raw = original.get(node) ?? current;
  const key = raw.trim();
  if (!uiPhrase(key)) return;
  if (!original.has(node)) original.set(node, raw);
  const lead = raw.match(/^\s*/)?.[0] ?? "";
  const tail = raw.match(/\s*$/)?.[0] ?? "";
  if (lang === "en") {
    if (node.nodeValue !== raw) node.nodeValue = raw;
    return;
  }
  const hit = dict[key];
  if (hit && hit !== key) {
    const next = lead + hit + tail;
    if (node.nodeValue !== next) node.nodeValue = next;
    return;
  }
  if (values.has(key)) return;
  notePhrase(key);
}

function walk(root: Node, lang: string, dict: Record<string, string>) {
  const values = new Set(Object.values(dict));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = walker.nextNode();
  let steps = 0;
  while (n && steps < 2500) {
    paint(n as Text, lang, dict, values);
    n = walker.nextNode();
    steps++;
  }
}

export default function UiTranslator() {
  const lang = useLang((s) => s.lang);
  const dict = useLang((s) => s.dict);
  useEffect(() => {
    if (typeof document === "undefined") return;
    let frame = 0;
    const run = () => {
      frame = 0;
      walk(document.body, useLang.getState().lang, useLang.getState().dict);
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(run);
    };
    schedule();
    const obs = new MutationObserver(schedule);
    obs.observe(document.body, { subtree: true, childList: true, characterData: true });
    return () => {
      obs.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [lang, dict]);
  return null;
}
