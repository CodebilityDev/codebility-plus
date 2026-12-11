import type { Metadata } from "next";

import { MochiChatSection } from "@/components/landing/mochi/MochiChatSection";
import { MochiHero } from "@/components/landing/mochi/MochiHero";
import {
  MochiCapabilities,
  MochiIdentity,
  MochiWorkflow,
} from "@/components/landing/mochi/MochiSections";

export const metadata: Metadata = {
  title: "Meet MOCHI, Codebility's AI Companion",
  description:
    "MOCHI is Codebility's Modular Operational Companion for Helpful Interactions. Ask about Codebility as a visitor, or sign in for answers from your workspace.",
  alternates: { canonical: "https://www.codebility.tech/mochi" },
  openGraph: {
    title: "Meet MOCHI | Codebility",
    description:
      "Codebility's AI companion answers from your workspace when you are signed in, and books calls for visitors.",
    url: "https://www.codebility.tech/mochi",
    images: [
      { url: "/og-image.jpg", width: 1200, height: 630, alt: "MOCHI" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Meet MOCHI | Codebility",
    description:
      "Codebility's AI companion answers from your workspace when you are signed in, and books calls for visitors.",
    images: ["/og-image.jpg"],
  },
};

export default function MochiPage() {
  return (
    <>
      <MochiHero />
      <MochiChatSection />
      <MochiCapabilities />
      <MochiWorkflow />
      <MochiIdentity />
    </>
  );
}
