import type { Metadata } from "next";
import { InvestigationConsole } from "@/components/investigation-console";

export const metadata: Metadata = {
  title: "People Intelligence",
  description: "Public profiles, scholarly authors, Wikipedia and archive records for a person's name.",
};

const SOURCES = ["github-search", "wikipedia", "hn", "openalex", "archive", "github-repos"];

export default function PeoplePage() {
  return (
    <InvestigationConsole
      eyebrow="People intelligence"
      title="Find the public record, not a private dossier."
      description="Search open encyclopedic, scholarly, developer and archival sources. Results are leads with provenance, not identity confirmation. Do not use this to profile private individuals."
      defaultType="name"
      allowedTypes={["name", "query"]}
      allowedSources={SOURCES}
      placeholder="A public figure, researcher or author"
      examples={[
        { label: "researcher", query: "Ada Lovelace" },
        { label: "author", query: "Tim Berners-Lee" },
      ]}
    />
  );
}
