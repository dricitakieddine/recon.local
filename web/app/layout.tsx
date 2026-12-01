import type { Metadata } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SiteNav } from "@/components/site-nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "recon.local — OSINT workspace",
  description: "Mini, professional, self-hosted OSINT. Type a selector, get aggregated results from free keyless sources, save to a case.",
};

// runs before paint to avoid theme flash; dark is default
const themeInit = `
(function(){try{
  var t=localStorage.getItem('recon.theme');
  var d=document.documentElement;
  if(t==='light'){d.classList.add('light');d.classList.remove('dark');}
  else{d.classList.add('dark');d.classList.remove('light');}
}catch(e){document.documentElement.classList.add('dark');}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <TooltipProvider delayDuration={200}>
          <div className="flex min-h-screen flex-col">
            <SiteNav />
            <main className="flex-1">{children}</main>
            <footer className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              recon.local · self-hosted · keyless sources · no auth · 127.0.0.1 · OSINT output may be incomplete or wrong; verify before acting.
            </footer>
          </div>
        </TooltipProvider>
      </body>
    </html>
  );
}
