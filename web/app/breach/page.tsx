import type { Metadata } from "next";
import { BreachClient } from "@/components/breach-client";

export const metadata: Metadata = {
  title: "Breach Intelligence",
  description: "Authoritative HIBP account links and a private Pwned Passwords range check. No fabricated breach hits.",
};

export default function BreachPage() {
  return <BreachClient />;
}
