import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Social Intelligence",
  description: "Public social and developer profile discovery with explicit manual-verification links.",
};

const SOURCES = ["github", "github-search", "profiles", "hn"];

export default function SocialPage() {
  return (
    <InvestigationConsole
      eyebrow="Social intelligence"
      title="Correlate public social presence."
      description="Start from a handle. GitHub facts are verified; Hacker News results are public search matches; the profile matrix opens each network for manual verification. No scraping and no account-existence claims."
      fixedType="username"
      allowedSources={SOURCES}
      placeholder="@handle"
      examples={[{ label: "example", query: "torvalds" }]}
    />
  );
}
