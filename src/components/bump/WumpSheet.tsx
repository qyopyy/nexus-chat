"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A modal in the browser's top layer. It is also portalled to <body> with its own z-index, so
 * even where the top layer is not honoured the mobile shell's tab bar can never sit over its buttons.
 * The portal is created after mount, so the server and the first client render agree (nothing).
 */
export default function WumpSheet({ label, onDismiss, dismissOnBackdrop = false, children }: {
  label: string;
  onDismiss: () => void;
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!mounted || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [mounted]);
  if (!mounted) return null;
  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      className="wump-sheet"
      style={{ zIndex: 90 }}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (dismissOnBackdrop && event.target === event.currentTarget) onDismiss(); }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
