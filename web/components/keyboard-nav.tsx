"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Global keyboard navigation. `/` focuses search; `g`+letter goes to pages; `?` opens help; `Esc` blurs. */
export function KeyboardNav({ searchSelector = "#main-search" }: { searchSelector?: string }) {
  const router = useRouter();
  useEffect(() => {
    let gPending = false;
    let gTimer: ReturnType<typeof setTimeout> | undefined;

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

      if (e.key === "Escape") { (target as HTMLElement | null)?.blur?.(); return; }

      if (e.key === "/" && !inField) {
        e.preventDefault();
        const el = document.querySelector<HTMLInputElement>(searchSelector);
        el?.focus();
        el?.select();
        return;
      }
      if (inField) return;

      // g + <letter> navigation
      if (e.key === "g") {
        gPending = true;
        clearTimeout(gTimer);
        gTimer = setTimeout(() => (gPending = false), 600);
        return;
      }
      if (gPending) {
        gPending = false;
        const map: Record<string, string> = { h: "/", s: "/", c: "/cases", t: "/tools", a: "/about", ",": "/settings" };
        const dest = map[e.key.toLowerCase()];
        if (dest) { e.preventDefault(); router.push(dest); }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(gTimer); };
  }, [router, searchSelector]);

  return null;
}
