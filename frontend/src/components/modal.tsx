"use client";
import { useLayoutEffect, useRef, type ComponentProps } from "react";

export function Modal(props: ComponentProps<"dialog">) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    // A duplicated mounted dialog with the same ID must not block its own controls.
    if (dialog.id) {
      for (const other of document.querySelectorAll<HTMLDialogElement>("dialog")) {
        if (other !== dialog && other.id === dialog.id && other.open) other.close();
      }
    }
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog {...props} ref={ref} className="dialog" />;
}
