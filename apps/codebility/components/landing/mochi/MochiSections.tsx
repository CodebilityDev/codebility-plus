import {
  ArrowRight,
  BookOpenCheck,
  CalendarCheck,
  ListChecks,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/global/design-system/Button";
import { FeatureCard } from "@/components/global/design-system/FeatureCard";
import { SectionHeader } from "@/components/global/design-system/SectionHeader";
import { LandingContainer } from "@/components/global/layout/LandingContainer";

const capabilities = [
  {
    icon: BookOpenCheck,
    title: "Answers from your workspace",
    description:
      "Signed in, MOCHI reads the projects, tasks and applicant records your role can already see, then answers from them.",
  },
  {
    icon: ListChecks,
    title: "Deterministic quick actions",
    description:
      "Commands like My tasks, Due today, Overdue and My projects resolve as fixed reads, so the same question returns the same answer.",
  },
  {
    icon: ShieldCheck,
    title: "Approval before every write",
    description:
      "Member changes arrive as a proposal with a summary and its blast radius. Nothing is saved until you approve it.",
  },
  {
    icon: CalendarCheck,
    title: "Public answers and call booking",
    description:
      "Ask about services, CoDevs, careers or the program. When you want to talk, MOCHI books a 30-minute call inside the chat.",
  },
];

const workflowSteps = [
  {
    title: "Scoped to your tools",
    description:
      "We map the systems your team already works in, then connect only the ones the assistant needs.",
  },
  {
    title: "Reads with your permissions",
    description:
      "The assistant sees what the signed-in person can already see, and nothing more.",
  },
  {
    title: "Writes behind approval",
    description:
      "Every change is proposed, reviewed and approved before it lands.",
  },
  {
    title: "Voice and boundaries, set with you",
    description:
      "Tone, refusals and escalation paths are defined with your team instead of left to default.",
  },
];

const identityRows = [
  {
    term: "Name",
    title: "MOCHI",
    description:
      "Modular Operational Companion for Helpful Interactions. The acronym is spelled out on first meeting and shortened after that.",
  },
  {
    term: "Voice",
    title: "Warm, direct, short",
    description:
      "MOCHI answers in plain language, skips corporate filler, and says it is Codebility's AI assistant when asked.",
  },
  {
    term: "Boundaries",
    title: "Stays in scope",
    description:
      "It handles Codebility work and public questions. Unrelated coding, general knowledge and requests about its own instructions are refused.",
  },
  {
    term: "Two modes",
    title: "Visitor and member",
    description:
      "Visitors get public site answers and call booking. Signed-in members get workspace reads and proposed writes they can approve or deny.",
  },
];

export function MochiCapabilities() {
  return (
    <section className="border-t border-[color:var(--cb-border)] py-[var(--cb-space-64)] sm:py-[var(--cb-space-80)]">
      <LandingContainer>
        <SectionHeader
          eyebrowVariant="outline"
          align="center"
          eyebrow="WHAT MOCHI CAN DO"
          title="One assistant,"
          accent="two kinds of help"
          description="MOCHI keeps public questions and member work in one place, with a different set of rules for each."
        />

        <ul className="mt-[var(--cb-space-40)] grid grid-cols-1 gap-[var(--cb-space-16)] sm:grid-cols-2 lg:grid-cols-4">
          {capabilities.map((capability) => {
            const Icon = capability.icon;

            return (
              <li key={capability.title}>
                <FeatureCard
                  icon={<Icon aria-hidden />}
                  title={capability.title}
                  description={capability.description}
                  className="h-full"
                />
              </li>
            );
          })}
        </ul>
      </LandingContainer>
    </section>
  );
}

export function MochiWorkflow() {
  return (
    <section className="border-t border-[color:var(--cb-border)] py-[var(--cb-space-64)] sm:py-[var(--cb-space-80)]">
      <LandingContainer className="grid gap-[var(--cb-space-40)] lg:grid-cols-2 lg:items-center lg:gap-[var(--cb-space-64)]">
        <div>
          <SectionHeader
            eyebrowVariant="outline"
            eyebrow="BUILT FOR YOUR WORKFLOW"
            title="An assistant shaped like"
            accent="the way you work"
            description="MOCHI is the example, not the ceiling. Codebility designs and integrates an AI assistant around your tools, your permissions and your voice, then ships it inside the product your team already uses."
          />

          <div className="mt-[var(--cb-space-32)]">
            <Button
              asChild
              className="shadow-[0_0_36px_color-mix(in_srgb,var(--cb-primary)_35%,transparent)]"
            >
              <Link href="/#contact">
                Book an AI integration call
                <ArrowRight
                  aria-hidden
                  className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
                />
              </Link>
            </Button>
          </div>
        </div>

        <ol className="flex flex-col gap-[var(--cb-space-12)]">
          {workflowSteps.map((step, index) => (
            <li
              key={step.title}
              className="flex gap-[var(--cb-space-16)] rounded-[var(--cb-radius-16)] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] p-[var(--cb-space-20)]"
            >
              <span
                aria-hidden
                className="flex h-[var(--cb-size-36)] w-[var(--cb-size-36)] shrink-0 items-center justify-center rounded-[var(--cb-radius-full)] border border-[color:var(--cb-pill-border)] bg-[color:var(--cb-pill-bg)] text-sm font-semibold text-[color:var(--cb-p200)]"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="flex flex-col gap-[var(--cb-space-4)]">
                <h3 className="text-[17px] font-semibold leading-6 text-[color:var(--cb-text)]">
                  {step.title}
                </h3>
                <p className="text-sm leading-6 text-[color:var(--cb-text-muted)]">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </LandingContainer>
    </section>
  );
}

export function MochiIdentity() {
  return (
    <section className="border-t border-[color:var(--cb-border)] py-[var(--cb-space-64)] sm:py-[var(--cb-space-80)]">
      <LandingContainer className="grid gap-[var(--cb-space-40)] lg:grid-cols-[0.85fr_1.15fr] lg:items-start lg:gap-[var(--cb-space-64)]">
        <SectionHeader
          eyebrowVariant="outline"
          eyebrow="GET TO KNOW MOCHI"
          title="A name, a voice,"
          accent="and a clear scope"
          description="MOCHI is one assistant with two audiences. These are the rules it follows for both."
        />

        <dl className="rounded-[var(--cb-radius-24)] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] px-[var(--cb-space-24)]">
          {identityRows.map((row) => (
            <div
              key={row.term}
              className="flex flex-col gap-[var(--cb-space-8)] border-b border-[color:var(--cb-border)] py-[var(--cb-space-24)] last:border-b-0 sm:flex-row sm:gap-[var(--cb-space-24)]"
            >
              <dt className="shrink-0 text-[11px] font-semibold uppercase leading-4 tracking-[0.2em] text-[color:var(--cb-text-muted)] sm:w-[112px] sm:pt-[3px]">
                {row.term}
              </dt>
              <dd className="flex flex-col gap-[var(--cb-space-4)]">
                <span className="text-lg font-semibold leading-6 text-[color:var(--cb-text)]">
                  {row.title}
                </span>
                <span className="text-sm leading-6 text-[color:var(--cb-text-muted)]">
                  {row.description}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </LandingContainer>
    </section>
  );
}
