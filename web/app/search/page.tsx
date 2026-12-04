import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Investigation Workspace",
  description: "Run a keyless OSINT investigation across domains, IPs, emails, usernames, phones, URLs and public data.",
};

export default function SearchPage() {
  return (
    <InvestigationConsole
      eyebrow="Investigation workspace"
      title="Start with a selector. Leave with evidence."
      description="Auto-detect the selector type, choose your sources and stream attributed results. Everything is saved locally to this browser and can be turned into a case, graph or report."
      defaultType="domain"
      placeholder="domain · IP · email · username · phone · URL · name"
      examples={[
        { label: "domain", query: "example.com", type: "domain" },
        { label: "IP", query: "8.8.8.8", type: "ip" },
        { label: "email", query: "analyst@example.com", type: "email" },
        { label: "username", query: "torvalds", type: "username" },
        { label: "URL", query: "https://example.com", type: "url" },
      ]}
    />
  );
}
