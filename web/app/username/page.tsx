import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Username Intelligence",
  description: "GitHub profile facts, public search matches and a manual profile verification matrix.",
};

const SOURCES = ["github", "github-search", "profiles", "hn"];

export default function UsernamePage() {
  return (
    <InvestigationConsole
      eyebrow="Username intelligence"
      title="Trace a handle across public networks."
      description="GitHub profile and repository facts are verified from the GitHub API. The profile matrix gives you direct links to check other networks manually — VEYLSINT never asserts that an account exists just because a URL resolves."
      fixedType="username"
      allowedSources={SOURCES}
      placeholder="@torvalds"
      examples={[
        { label: "GitHub", query: "torvalds" },
        { label: "handle", query: "sama" },
      ]}
    />
  );
}
