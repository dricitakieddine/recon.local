import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  display: "swap",
  weight: "100 900",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  display: "swap",
  weight: "100 900",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://dricitakieddine.github.io/veylsint/"),
  title: {
    default: "VEYLSINT — The World of Open Intelligence",
    template: "%s · VEYLSINT",
  },
  description:
    "VEYLSINT is a professional, static-first OSINT workspace. Investigate domains, IPs, emails, usernames, phones, breaches and public records with genuinely keyless sources — no account, no API key, no upload.",
  applicationName: "VEYLSINT",
  keywords: [
    "OSINT",
    "open source intelligence",
    "cybersecurity",
    "threat intelligence",
    "domain intelligence",
    "IP intelligence",
    "investigation workspace",
  ],
  authors: [{ name: "VEYLSINT contributors" }],
  creator: "VEYLSINT",
  openGraph: {
    title: "VEYLSINT — The World of Open Intelligence",
    description: "A static-first, keyless OSINT workstation. Investigate public information without an account or API key.",
    url: "https://dricitakieddine.github.io/veylsint/",
    siteName: "VEYLSINT",
    type: "website",
    images: [{ url: "https://dricitakieddine.github.io/veylsint/og.png", width: 1200, height: 630, alt: "VEYLSINT — The World of Open Intelligence" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "VEYLSINT — The World of Open Intelligence",
    description: "Static-first, keyless OSINT workstation.",
    images: ["https://dricitakieddine.github.io/veylsint/og.png"],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#040705",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

const themeInit = `
(function(){try{
  var t=localStorage.getItem('veylsint.theme')||'dark';
  var d=document.documentElement;
  if(t==='light'){d.classList.add('light');d.classList.remove('dark');}
  else{d.classList.add('dark');d.classList.remove('light');}
  var m=localStorage.getItem('veylsint.prefs.v1');
  if(m){var p=JSON.parse(m);if(p&&p.reduceMotion){d.classList.add('reduce-motion');}}
}catch(e){document.documentElement.classList.add('dark');}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <TooltipProvider delayDuration={180}>
          <AppShell>{children}</AppShell>
        </TooltipProvider>
      </body>
    </html>
  );
}
