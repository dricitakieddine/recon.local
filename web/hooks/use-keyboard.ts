"use client";
import { useEffect } from "react";

export type Handler = (e: KeyboardEvent) => void;

/** Register a global key handler; ignores events from inputs/textareas/contenteditable. */
export function useGlobalKey(keys: string, handler: Handler, opts?: { allowInInputs?: boolean }) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (!opts?.allowInInputs) {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      }
      if (keys === "*" || e.key === keys) handler(e);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [keys, handler, opts?.allowInInputs]);
}
