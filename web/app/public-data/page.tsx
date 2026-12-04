import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "Public Data Search",
  description: "Search Wikipedia, Hacker News, OpenAlex, the Internet Archive and public GitHub repositories.",
};

const SOURCES = ["wikipedia", "hn", "openalex", "archive", "github-repos"];

export default function PublicDataPage() {
  return (
    <InvestigationConsole
      eyebrow="Public data search"
      title="Search the open record."
      description="Query open knowledge, discussion, scholarship, archives and public code. This is discovery, not attribution: every hit links back to its origin."
      defaultType="query"
      allowedTypes={["query", "name"]}
      allowedSources={SOURCES}
      placeholder="A topic, phrase, organization or public event"
      examples={[
        { label: "methodology", query: "OSINT methodology" },
        { label: "topic", query: "certificate transparency" },
      ]}
    />
  );
}
