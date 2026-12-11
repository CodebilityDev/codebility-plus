import { SectionHeader } from "@/components/global/design-system/SectionHeader";
import { LandingContainer } from "@/components/global/layout/LandingContainer";
import { MochiChat } from "@/components/landing/mochi/MochiChat";

export function MochiChatSection() {
  return (
    <section
      id="mochi-chat"
      tabIndex={-1}
      className="scroll-mt-24 border-t border-[color:var(--cb-border)] py-[var(--cb-space-64)] focus:outline-none sm:py-[var(--cb-space-80)]"
    >
      <LandingContainer>
        <SectionHeader
          eyebrowVariant="outline"
          align="center"
          eyebrow="TALK TO MOCHI"
          title="Ask MOCHI"
          accent="right here"
          description="No popup and no new tab. Visitors can ask about Codebility, and signed-in members can ask about their workspace."
        />

        <div className="relative mx-auto mt-[var(--cb-space-40)] max-w-[880px]">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-10 h-64 bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--cb-primary)_22%,transparent)_0%,transparent_70%)] blur-2xl"
          />

          <div className="relative rounded-[var(--cb-radius-24)] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] p-[var(--cb-space-8)] sm:p-[var(--cb-space-12)]">
            <MochiChat />
          </div>

          <p className="mt-[var(--cb-space-12)] text-center text-xs leading-5 text-[color:var(--cb-text-muted)]">
            Enter sends your message. Shift + Enter starts a new line.
          </p>
        </div>
      </LandingContainer>
    </section>
  );
}
