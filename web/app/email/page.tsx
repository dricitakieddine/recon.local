import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Email Intelligence",
  description: "MX, SPF, DMARC, RDAP and a local Gravatar probe for an email address — no key, no upload.",
};

const SOURCES = ["dns", "rdap", "email", "breach"];

export default function EmailPage() {
  return (
    <InvestigationConsole
      eyebrow="Email intelligence"
      title="Read the public mail posture."
      description="Check MX, SPF and DMARC policy for the domain, probe Gravatar locally with a locally computed hash, and open the authoritative breach checks. The address is never uploaded to VEYLSINT."
      fixedType="email"
      allowedSources={SOURCES}
      placeholder="analyst@example.com"
      examples={[
        { label: "example", query: "analyst@example.com" },
        { label: "proton", query: "hello@proton.me" },
      ]}
    />
  );
}
