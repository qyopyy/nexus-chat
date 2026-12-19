"use client";

import { cn } from "@/lib/utils";

export default function EmptyState({
  icon,
  title,
  body,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto flex max-w-sm flex-col items-center px-6 py-14 text-center", className)}>
      {icon && <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-white/[.06] text-3xl shadow-inner">{icon}</div>}
      <div className="text-[17px] font-semibold tracking-tight text-txt">{title}</div>
      {body && <p className="mt-1.5 text-sm leading-relaxed text-sub">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
