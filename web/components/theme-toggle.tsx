"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadPrefs, savePrefs } from "@/lib/store";

export function ThemeToggle() {
  const [light, setLight] = useState(false);

  useEffect(() => {
    setLight(document.documentElement.classList.contains("light"));
  }, []);

  function toggle() {
    const root = document.documentElement;
    const nowLight = !root.classList.contains("light");
    root.classList.toggle("light", nowLight);
    root.classList.toggle("dark", !nowLight);
    const prefs = loadPrefs();
    prefs.theme = nowLight ? "light" : "dark";
    savePrefs(prefs);
    window.dispatchEvent(new Event("veylsint:prefs"));
    setLight(nowLight);
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      title={light ? "Dark" : "Light"}
      className="h-8 w-8"
    >
      {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </Button>
  );
}
