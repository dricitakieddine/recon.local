import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "IP Intelligence",
  description: "ASN, geolocation, reverse DNS and public banner observations for an IP address — keyless.",
};

const SOURCES = ["ipwhois", "internetdb", "rdap", "ptr", "otx"];

export default function IpPage() {
  return (
    <InvestigationConsole
      eyebrow="IP intelligence"
      title="Understand an address without touching it."
      description="Public geolocation, network ownership, reverse DNS, RDAP network records and Shodan InternetDB banner observations. Port observations are not vulnerability claims."
      fixedType="ip"
      allowedSources={SOURCES}
      placeholder="8.8.8.8 or 2606:4700:4700::1111"
      examples={[
        { label: "Google DNS", query: "8.8.8.8" },
        { label: "Cloudflare", query: "1.1.1.1" },
      ]}
    />
  );
}
