"use client";
import { useEffect, useState } from "react";
import { Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost, apiGet } from "@/lib/api";

export function KillSwitch() {
  const [engaged, setEngaged] = useState(false);

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const s = await apiGet<{ kill_engaged: boolean }>("/api/kill/status");
        if (!stop) setEngaged(s.kill_engaged);
      } catch { /* backend may be down; ignore */ }
    };
    poll();
    const id = setInterval(poll, 3000);
    return () => { stop = true; clearInterval(id); };
  }, []);

  async function toggle() {
    try {
      if (engaged) {
        await apiPost("/api/kill/reset");
        setEngaged(false);
      } else {
        await apiPost("/api/kill");
        setEngaged(true);
      }
    } catch { /* ignore */ }
  }

  return (
    <Button
      variant={engaged ? "destructive" : "ghost"}
      size="sm"
      onClick={toggle}
      aria-pressed={engaged}
      title={engaged ? "Kill switch engaged — click to reset" : "Global kill switch: abort all in-flight modules"}
      className="gap-1.5"
    >
      <Square className="h-3 w-3 fill-current" />
      {engaged ? "STOPPED" : "Kill"}
    </Button>
  );
}
