"use client";
import { Languages } from "lucide-react";
import { LANGS, BUILTIN } from "@/lib/i18n/langs";
import { useLang, useT } from "@/lib/i18n/store";

/** Language switcher used in every app's settings. English and Hungarian are built in; the rest are translated by AI the first time. */
export default function LanguagePicker({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const { lang, busy, error, downUntil, setLang, retryTranslate } = useLang();
  const t = useT();
  const translateDownNow = downUntil > Date.now();
  return (
    <div className={className}>
      <label className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Languages className="size-4 opacity-70" />
          {t("Language")}
        </span>
        <select
          value={lang}
          onChange={(e) => void setLang(e.target.value)}
          aria-label={t("Language")}
          className="max-w-[55%] rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-sm text-inherit outline-none"
        >
          {LANGS.map((l) => (
            <option key={l.code} value={l.code} className="text-black">
              {l.name}
              {l.name !== l.en ? ` · ${l.en}` : ""}
            </option>
          ))}
        </select>
      </label>
      {!compact && (
        <p className="mt-1.5 text-[11px] leading-snug opacity-60" role="status">
          {busy ? t("Translating…") : error ? error : BUILTIN.includes(lang) ? t("Built-in translation.") : t("Translated by AI. Some words may be off.")}
        </p>
      )}
      {!compact && translateDownNow && !busy && (
        <button
          type="button"
          onClick={() => void retryTranslate()}
          className="mt-2 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/15"
        >
          {t("Retry translation")}
        </button>
      )}
    </div>
  );
}
