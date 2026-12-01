"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CopyButton({ value, className, label = "Copy" }: { value: string; className?: string; label?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1200);
    } catch { /* clipboard blocked */ }
  }
  return (
    <Button variant="ghost" size="icon" onClick={copy} aria-label={label} title={label} className={cn("h-6 w-6", className)}>
      {done ? <Check className="h-3 w-3 text-accent" /> : <Copy className="h-3 w-3" />}
    </Button>
  );
}
