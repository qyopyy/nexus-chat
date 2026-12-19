"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** A modal in the browser's top layer, including when Wump is embedded in the mobile shell. */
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
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="wump-sheet"
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (dismissOnBackdrop && event.target === event.currentTarget) onDismiss(); }}
    >
      {children}
    </dialog>
  );
}
