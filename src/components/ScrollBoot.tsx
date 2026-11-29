"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { isDocRoute } from "@/lib/docPage";

/** Normal pages (admin, share, iPhone tools, settings pages…) scroll with the finger; the app screens keep their own layout. */
export default function ScrollBoot() {
  const path = usePathname();
  useLayoutEffect(() => {
    const el = document.documentElement;
    if (isDocRoute(path)) el.setAttribute("data-doc", "");
    else el.removeAttribute("data-doc");
  }, [path]);
  return null;
}
