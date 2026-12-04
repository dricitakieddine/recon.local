import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Domain Intelligence",
  description: "DNS, RDAP, Wayback archives, passive DNS and public threat context for any domain — keyless.",
};

const SOURCES = ["dns", "rdap", "wayback", "otx"];

export default function DomainPage() {
  return (
    <InvestigationConsole
      eyebrow="Domain intelligence"
      title="Map a domain's public footprint."
      description="Resolve DNS records, registration events, nameservers, archive history, passive DNS and community threat context. Every data point keeps its source and fetch time."
      fixedType="domain"
      allowedSources={SOURCES}
      placeholder="example.com — or https://example.com/path"
      examples={[
        { label: "github.com", query: "github.com" },
        { label: "wikipedia.org", query: "wikipedia.org" },
      ]}
    />
  );
}
