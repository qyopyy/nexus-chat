"use client";
import { useLang } from "@/lib/i18n/store";
import { KHU } from "@/lib/kreta/strings";

/** Text for the KRÉTA screens: Hungarian when the app is in Hungarian, English otherwise. `{n}` style placeholders. */
export function useK() {
  const lang = useLang((s) => s.lang);
  const hu = lang === "hu";
  const k = (key: string, vars?: Record<string, string | number>): string => {
    const base = hu ? (KHU[key] ?? key) : key;
    return vars ? base.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : base;
  };
  return { k, hu };
}
