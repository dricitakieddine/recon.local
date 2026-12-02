"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { KillSwitch } from "@/components/kill-switch";
import { UnlockButton } from "@/components/unlock";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Search", key: "s" },
  { href: "/cases", label: "Cases", key: "c" },
  { href: "/tools", label: "Tools", key: "t" },
  { href: "/settings", label: "Settings", key: "," },
  { href: "/about", label: "About", key: "?" },
];

export function SiteNav() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-12 max-w-[1400px] items-center gap-2 px-3">
        <Link href="/" className="mr-2 flex items-center gap-2 font-mono text-sm font-semibold tracking-tight" aria-label="recon.local home">
          <span className="dot dot-verified" /> recon.local
        </Link>
        <nav className="flex items-center gap-1" aria-label="Primary">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                "rounded-md px-2 py-1 text-xs transition-colors hover:bg-secondary",
                pathname === n.href || (n.href !== "/" && pathname?.startsWith(n.href)) ? "text-accent" : "text-muted-foreground"
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <UnlockButton />
          <KillSwitch />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
