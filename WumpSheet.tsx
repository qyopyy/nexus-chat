"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** A modal in the browser's top layer. It is portalled to <body> so the mobile shell's tab bar can never cover its buttons. */
export default function WumpSheet({ label, onDismiss, dismissOnBackdrop = false, children }: {
  label: string;
  onDismiss: () => void;
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      className="wump-sheet"
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (dismissOnBackdrop && event.target === event.currentTarget) onDismiss(); }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
