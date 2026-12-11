import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/global/design-system/Button";
import { Eyebrow } from "@/components/global/design-system/Eyebrow";
import { LandingContainer } from "@/components/global/layout/LandingContainer";

export function MochiHero() {
  return (
    <section
      id="top"
      className="relative overflow-hidden pb-[var(--cb-space-64)] pt-[var(--cb-space-80)] lg:pb-[var(--cb-space-80)] lg:pt-[var(--cb-space-96)]"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-x-0 top-0 h-[44rem] bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,color-mix(in_srgb,var(--cb-primary)_34%,transparent)_0%,color-mix(in_srgb,var(--cb-primary)_12%,transparent)_45%,transparent_80%)]" />
        <div className="absolute inset-x-0 top-0 h-[44rem] bg-[linear-gradient(color-mix(in_srgb,var(--cb-white)_4%,transparent)_1px,transparent_1px),linear-gradient(90deg,color-mix(in_srgb,var(--cb-white)_4%,transparent)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      </div>

      <LandingContainer className="relative flex flex-col items-center">
        <Eyebrow
          variant="outline"
          className="px-[var(--cb-space-16)] tracking-[0.24em]"
        >
          MEET MOCHI
        </Eyebrow>

        <h1 className="mt-[var(--cb-space-28)] max-w-[980px] text-balance text-center text-[44px] font-bold leading-[1.08] tracking-[-0.03em] text-[color:var(--cb-text)] sm:text-[56px] sm:leading-[1.05] lg:text-[68px] lg:leading-[1.08]">
          Your workspace,
          <span className="cb-accent-text mx-auto block w-fit">
            answered by MOCHI
          </span>
        </h1>

        <p className="mt-[var(--cb-space-20)] text-center text-[11px] font-semibold uppercase leading-4 tracking-[0.22em] text-[color:var(--cb-text-muted)] sm:text-xs sm:leading-5">
          Modular Operational Companion for Helpful Interactions
        </p>

        <p className="mt-[var(--cb-space-16)] max-w-[680px] text-center text-base leading-7 text-[color:var(--cb-text-muted)] sm:text-lg sm:leading-[30px]">
          MOCHI is Codebility&apos;s AI companion. Signed in, it answers from
          the work you already have access to. On the public site, it answers
          questions about Codebility and books a 30-minute call.
        </p>

        <div className="mt-[var(--cb-space-32)] flex flex-wrap items-center justify-center gap-[var(--cb-space-12)]">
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
          <Button asChild variant="outline">
            <a href="#mochi-chat">
              Talk to MOCHI
              <ArrowDown
                aria-hidden
                className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
              />
            </a>
          </Button>
        </div>
      </LandingContainer>
    </section>
  );
}
