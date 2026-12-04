"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AtSign,
  ChevronRight,
  Compass,
  Database,
  FileText,
  GitBranch,
  Globe,
  History,
  Info,
  KeyRound,
  LayoutDashboard,
  Menu,
  Network,
  Phone,
  Plus,
  Radio,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Terminal,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { AmbientBackground } from "@/components/ambient-background";
import { BrandLockup, BrandMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { backendEnabled } from "@/lib/backend";
import { detectSelector } from "@/lib/osint";
import { cn } from "@/lib/utils";

const GROUPS = [
  {
    label: "Integrity",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/map", label: "Global Map", icon: Compass },
      { href: "/people", label: "People Intelligence", icon: Users },
      { href: "/username", label: "Username Intelligence", icon: AtSign },
      { href: "/email", label: "Email Intelligence", icon: KeyRound },
      { href: "/domain", label: "Domain Intelligence", icon: Globe },
      { href: "/ip", label: "IP Intelligence", icon: Network },
      { href: "/phone", label: "Phone Intelligence", icon: Phone },
      { href: "/social", label: "Social Intelligence", icon: Share2 },
      { href: "/breach", label: "Breach Intelligence", icon: ShieldCheck },
      { href: "/public-data", label: "Public Data Search", icon: Database },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/search", label: "Investigation Workspace", icon: Search },
      { href: "/history", label: "Investigation History", icon: History },
      { href: "/graph", label: "Intelligence Graph", icon: GitBranch },
      { href: "/reports", label: "Reports & Exports", icon: FileText },
      { href: "/tools", label: "OSINT Tools", icon: Wrench },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/about", label: "About VEYLSINT", icon: Info },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/": "Command Overview",
  "/map": "Global Intelligence Map",
  "/people": "People Intelligence",
  "/username": "Username Intelligence",
  "/email": "Email Intelligence",
  "/domain": "Domain Intelligence",
  "/ip": "IP Intelligence",
  "/phone": "Phone Intelligence",
  "/social": "Social Intelligence",
  "/breach": "Breach Intelligence",
  "/public-data": "Public Data Search",
  "/search": "Investigation Workspace",
  "/workspace": "Investigation",
  "/history": "Investigation History",
  "/graph": "Intelligence Graph",
  "/reports": "Reports & Exports",
  "/case": "Case File",
  "/tools": "OSINT Tools",
  "/settings": "Settings",
  "/about": "About VEYLSINT",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [backend, setBackend] = useState(false);
  const globalRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    setBackend(backendEnabled());
  }, [pathname]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        globalRef.current?.focus();
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        globalRef.current?.focus();
      } else if (event.key === "Escape" && document.activeElement === globalRef.current) {
        globalRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submitGlobal(event: React.FormEvent) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    const type = detectSelector(value);
    setMobileOpen(false);
    router.push(`/search?q=${encodeURIComponent(value)}&type=${encodeURIComponent(type)}`);
  }

  const title = TITLES[pathname || "/"] || "VEYLSINT";

  return (
    <div className="min-h-screen">
      <AmbientBackground />

      {/* mobile top bar */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border/80 bg-background/85 px-3 backdrop-blur-xl lg:hidden">
        <Button variant="ghost" size="icon" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
          <Menu className="h-5 w-5" />
        </Button>
        <Link href="/" className="flex items-center gap-2">
          <BrandMark size={24} />
          <span className="font-mono text-[13px] font-semibold tracking-[0.24em]">VEYLSINT</span>
        </Link>
        <span className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Link href="/search" aria-label="New investigation">
            <Button size="icon" className="h-8 w-8">
              <Plus className="h-4 w-4" />
            </Button>
          </Link>
        </span>
      </header>

      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r border-border/80 bg-[#040705]/90 backdrop-blur-xl lg:flex lg:flex-col">
        <div className="flex h-16 items-center border-b border-border/70 px-4">
          <Link href="/" aria-label="VEYLSINT home">
            <BrandLockup />
          </Link>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary">
          {GROUPS.map((group) => (
            <div key={group.label} className="mb-5">
              <p className="eyebrow mb-2 px-2.5">{group.label}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} className="nav-link" data-active={active}>
                      <Icon className="h-4 w-4 shrink-0 opacity-80" />
                      <span className="truncate">{item.label}</span>
                      {active && <ChevronRight className="ml-auto h-3 w-3 opacity-60" />}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-border/70 p-3">
          <div className="rounded-md border border-border/70 bg-muted/20 p-2.5">
            <div className="flex items-center gap-2">
              <span className={cn("dot", backend ? "dot-verified" : "dot-unverified")} />
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                {backend ? "backend attached" : "browser engine"}
              </span>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground/80">
              {backend
                ? "Self-hosted FastAPI is configured. Search still runs locally by default."
                : "Keyless sources run directly in your browser. Nothing is uploaded."}
            </p>
          </div>
          <p className="mt-2 px-1 font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground/60">v1.0.0 · static-first</p>
        </div>
      </aside>

      {/* mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[290px] flex-col border-r border-border bg-[#040705] shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-border/70 px-4">
              <Link href="/" onClick={() => setMobileOpen(false)}>
                <BrandLockup />
              </Link>
              <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4">
              {GROUPS.map((group) => (
                <div key={group.label} className="mb-5">
                  <p className="eyebrow mb-2 px-2.5">{group.label}</p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const active = item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
                      const Icon = item.icon;
                      return (
                        <Link key={item.href} href={item.href} className="nav-link" data-active={active} onClick={() => setMobileOpen(false)}>
                          <Icon className="h-4 w-4 shrink-0 opacity-80" />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </div>
      )}

      <div className="lg:pl-[248px]">
        {/* desktop top bar */}
        <header className="sticky top-0 z-30 hidden h-16 items-center gap-4 border-b border-border/70 bg-background/75 px-5 backdrop-blur-xl lg:flex">
          <div className="flex min-w-0 items-center gap-2">
            <Terminal className="h-3.5 w-3.5 text-accent/80" />
            <span className="eyebrow">VEYLSINT /</span>
            <span className="truncate text-xs text-foreground/90">{title}</span>
          </div>

          <form onSubmit={submitGlobal} className="relative ml-auto w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={globalRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Global selector search · domain, IP, email, username…"
              aria-label="Global selector search"
              className="h-9 w-full rounded-md border border-border/80 bg-card/60 pl-9 pr-16 font-mono text-[11px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-accent/40"
              spellCheck={false}
              autoComplete="off"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[9px] text-muted-foreground/70">⌘K</span>
          </form>

          <div className="flex items-center gap-1.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-border/70 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground xl:flex">
              <Radio className="h-3 w-3 text-accent" />
              keyless
            </span>
            <ThemeToggle />
            <Link href="/search">
              <Button size="sm" className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                new investigation
              </Button>
            </Link>
          </div>
        </header>

        <main className="min-h-[calc(100vh-4rem)] animate-fade-up">{children}</main>

        <footer className="border-t border-border/60 px-5 py-5 text-[10px] leading-relaxed text-muted-foreground/70">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>
              <span className="font-mono tracking-[0.2em] text-foreground/80">VEYLSINT</span> · THE WORLD OF OPEN INTELLIGENCE · public, keyless sources only.
            </p>
            <p className="flex items-center gap-2">
              <Activity className="h-3 w-3" />
              OSINT output may be incomplete or wrong. Verify independently. Authorized use only.
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
