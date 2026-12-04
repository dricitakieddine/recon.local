import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Phone Intelligence",
  description: "Offline E.164 validation, country and line-type inference for a phone number.",
};

const SOURCES = ["phone"];

export default function PhonePage() {
  return (
    <InvestigationConsole
      eyebrow="Phone intelligence"
      title="Validate a number offline."
      description="libphonenumber metadata validates and formats the number locally. No HLR lookup, no carrier ping and no ownership claim. International format gives the best result."
      fixedType="phone"
      allowedSources={SOURCES}
      placeholder="+14155550123"
      examples={[
        { label: "US", query: "+14155550123" },
        { label: "UK", query: "+442079460000" },
      ]}
    />
  );
}
