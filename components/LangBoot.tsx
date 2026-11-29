"use client";
import { useEffect } from "react";
import { useLang } from "@/lib/i18n/store";

/** Applies the saved language (and text direction) once the app starts. */
export default function LangBoot() {
  const init = useLang((s) => s.init);
  useEffect(() => init(), [init]);
  return null;
}
