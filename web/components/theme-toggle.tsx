"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    setLight(document.documentElement.classList.contains("light"));
  }, []);
  function toggle() {
    const d = document.documentElement;
    const nowLight = !d.classList.contains("light");
    d.classList.toggle("light", nowLight);
    d.classList.toggle("dark", !nowLight);
    try { localStorage.setItem("recon.theme", nowLight ? "light" : "dark"); } catch { /* ignore */ }
    setLight(nowLight);
  }
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={light ? "Switch to dark theme" : "Switch to light theme"} title={light ? "Dark" : "Light"}>
      {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </Button>
  );
}
