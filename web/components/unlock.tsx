"use client";
import { useState } from "react";
import { Lock, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getToken, setToken } from "@/lib/api";

export function UnlockButton() {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const has = !!getToken();
  return (
    <span className="relative">
      <Button variant="ghost" size="icon" title={has ? "token set; change" : "unlock (APP_TOKEN)"} aria-label="unlock" onClick={() => setOpen((o) => !o)}>
        {has ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
      </Button>
      {open && (
        <span className="absolute right-0 z-50 mt-1 flex w-56 items-center gap-1 rounded border border-border bg-popover p-1 shadow">
          <Input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="APP_TOKEN" className="h-8 text-xs"
            onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { setToken(v.trim()); setOpen(false); location.reload(); } }} />
          <Button size="sm" onClick={() => { if (v.trim()) { setToken(v.trim()); setOpen(false); location.reload(); } }}>ok</Button>
        </span>
      )}
    </span>
  );
}
