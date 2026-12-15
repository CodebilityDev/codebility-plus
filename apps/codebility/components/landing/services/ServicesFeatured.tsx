"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Briefcase,
  Globe,
  Pause,
  Play,
  Sparkles,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@codevs/ui";

import { Button } from "@/components/global/design-system/Button";
import { Eyebrow } from "@/components/global/design-system/Eyebrow";
import { LandingContainer } from "@/components/global/layout/LandingContainer";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";
import {
  createTouchPauseController,
  FEATURED_AUTOPLAY_INTERVAL_MS,
  featuredAnnouncement,
  nextFeaturedSlideId,
  shouldAutoplay,
} from "@/utils/global/services-featured-controls";
import type { TouchPauseController } from "@/utils/global/services-featured-controls";
import {
  portfolioFeaturedCopy,
  portfolioFeaturedName,
  portfolioProjectHref,
} from "@/constants/landing/services/content";
import type {
  PortfolioCategoryId,
  PortfolioProject,
} from "@/types/landing/services/portfolio";

const featureIcons: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  globe: Globe,
  sparkles: Sparkles,
  users: Users,
};

const platformLabels: Record<
  Exclude<PortfolioCategoryId, "all">,
  string
> = {
  "web-apps": "Web application",
  "cms-storefronts": "E-commerce storefront",
  "mobile-apps": "Mobile application",
  "product-design": "Product design",
  "ai-development": "AI-powered platform",
};

function platformLabel(project: PortfolioProject) {
  const primary = project.categories[0];
  return primary ? platformLabels[primary] : "Web application";
}

function FeatureItem({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: string;
}) {
  const Icon = featureIcons[icon] ?? Sparkles;

  return (
    <div className="flex items-start gap-[var(--cb-space-12)]">
      <span className="flex h-[var(--cb-size-36)] w-[var(--cb-size-36)] shrink-0 items-center justify-center rounded-[10px] border border-[color:color-mix(in_srgb,var(--cb-primary)_35%,transparent)] bg-[color:color-mix(in_srgb,var(--cb-primary)_14%,transparent)] text-[color:var(--cb-p300)]">
        <Icon
          aria-hidden
          className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
        />
      </span>
      <div className="flex flex-col gap-[var(--cb-space-2)]">
        <span className="text-[15px] font-semibold leading-5 text-[color:var(--cb-text)]">
          {label}
        </span>
        <span className="text-[13px] leading-[19px] text-[color:var(--cb-text-muted)]">
          {value}
        </span>
      </div>
    </div>
  );
}

export function ServicesFeatured({
  project,
  secondary,
}: {
  project: PortfolioProject | undefined;
  secondary: PortfolioProject[];
}) {
  const slides = project ? [project, ...secondary] : secondary;
  const thumbnailSlides = project ? [...secondary, project] : secondary;
  const [activeId, setActiveId] = useState(slides[0]?.id ?? "");
  const [announcement, setAnnouncement] = useState("");
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const active = slides.find((item) => item.id === activeId) ?? slides[0];
  const slideIds = slides.map((item) => item.id).join("|");
  const canAutoplay = slides.length > 1 && !reducedMotion;
  const stripRef = useRef<HTMLDivElement>(null);
  const scrolledIdRef = useRef(activeId);
  const touchPauseRef = useRef<TouchPauseController | null>(null);

  useEffect(() => {
    if (scrolledIdRef.current === activeId) return;
    scrolledIdRef.current = activeId;

    if (window.matchMedia("(min-width: 640px)").matches) return;

    const strip = stripRef.current;
    const card = strip?.querySelector<HTMLElement>(
      `[data-thumbnail-id="${CSS.escape(activeId)}"]`,
    );

    if (!strip || !card) return;

    const padding = parseFloat(getComputedStyle(strip).scrollPaddingLeft) || 0;

    strip.scrollTo({
      left: card.offsetLeft - padding,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [activeId, reducedMotion]);

  useEffect(() => {
    const ids = slideIds ? slideIds.split("|") : [];

    if (
      !shouldAutoplay({
        slideCount: ids.length,
        reducedMotion,
        state: { paused, focused, touched },
      })
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;

      setActiveId((current) => nextFeaturedSlideId(ids, current));
      setAnnouncement(featuredAnnouncement({ kind: "advance" }));
    }, FEATURED_AUTOPLAY_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [activeId, focused, paused, reducedMotion, slideIds, touched]);

  useEffect(() => {
    const controller = createTouchPauseController(setTouched);
    touchPauseRef.current = controller;

    return () => {
      touchPauseRef.current = null;
      controller.dispose();
    };
  }, []);

  function holdAfterTouch() {
    touchPauseRef.current?.hold();
  }

  if (!active) return null;

  const isFeatured = project?.id === active.id;
  const features = isFeatured
    ? portfolioFeaturedCopy.features
    : [
        { icon: "briefcase", label: "Category", value: active.badge },
        { icon: "globe", label: "Platform", value: platformLabel(active) },
        {
          icon: "sparkles",
          label: "Status",
          value: active.websiteUrl ? "Live in production" : "Selected work",
        },
        { icon: "users", label: "Team", value: "Codebility CoDevs" },
      ];
  const title = isFeatured ? portfolioFeaturedCopy.title : active.name;
  const description = isFeatured
    ? portfolioFeaturedCopy.description
    : active.description;
  const href = portfolioProjectHref(active.id);

  return (
    <section
      onFocus={(event) => setFocused(event.target.matches(":focus-visible"))}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
      className="pb-[var(--cb-space-64)] sm:pb-[var(--cb-space-80)] lg:pb-[var(--cb-space-96)]"
    >
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
      <LandingContainer className="flex flex-col gap-[var(--cb-space-16)]">
        <article
          id="featured-project-panel"
          aria-label="Featured project"
          className="relative overflow-hidden rounded-[var(--cb-radius-24)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface)] shadow-[0_0_80px_-32px_color-mix(in_srgb,var(--cb-primary)_45%,transparent)]"
        >
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <div className="relative flex flex-col justify-between gap-[var(--cb-space-32)] p-[var(--cb-space-24)] sm:p-[var(--cb-space-32)] lg:px-[var(--cb-space-40)] lg:py-[var(--cb-space-40)]">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_90%_95%_at_0%_0%,color-mix(in_srgb,var(--cb-primary)_30%,transparent)_0%,transparent_68%)]"
              />

              <div key={active.id} className="cb-portfolio-slide-left relative">
                <div className="flex flex-wrap items-center gap-[var(--cb-space-12)]">
                  <Eyebrow variant="outline" className="tracking-[0.14em]">
                    {portfolioFeaturedCopy.eyebrow}
                  </Eyebrow>
                  {active.websiteUrl ? (
                    <span className="inline-flex h-[var(--cb-size-28)] items-center gap-[var(--cb-space-8)] rounded-[var(--cb-radius-full)] border border-[color:color-mix(in_srgb,var(--cb-success)_35%,transparent)] bg-[color:color-mix(in_srgb,var(--cb-success)_14%,transparent)] px-[var(--cb-space-16)] text-xs font-semibold leading-[18px] text-[color:var(--cb-success-text)]">
                      <span
                        aria-hidden
                        className="h-[6px] w-[6px] rounded-[var(--cb-radius-full)] bg-[color:var(--cb-success)]"
                      />
                      {portfolioFeaturedCopy.liveLabel}
                    </span>
                  ) : null}
                </div>

                <h2 className="mt-[var(--cb-space-20)] text-[32px] font-bold leading-[1.06] tracking-[-0.03em] text-[color:var(--cb-text)] lg:text-[40px]">
                  {title}
                </h2>

                <p className="mt-[var(--cb-space-12)] max-w-[480px] text-base leading-[1.7] text-[color:var(--cb-text-muted)]">
                  {description}
                </p>

                <div className="mt-[var(--cb-space-28)] grid gap-x-[var(--cb-space-32)] gap-y-[var(--cb-space-20)] sm:grid-cols-2">
                  {features.map((feature) => (
                    <FeatureItem
                      key={feature.label}
                      icon={feature.icon}
                      label={feature.label}
                      value={feature.value}
                    />
                  ))}
                </div>
              </div>

              <div className="relative flex flex-wrap items-center gap-[var(--cb-space-12)]">
                <Button
                  asChild
                  className="shadow-[0_0_32px_color-mix(in_srgb,var(--cb-primary)_35%,transparent)]"
                >
                  <Link href={href}>
                    {portfolioFeaturedCopy.viewLabel}
                    <ArrowRight
                      aria-hidden
                      className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
                    />
                  </Link>
                </Button>
                {active.websiteUrl ? (
                  <Button asChild variant="outline">
                    <a
                      href={active.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {portfolioFeaturedCopy.liveCta}
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>

            <div
              key={active.id}
              className="cb-portfolio-slide-right relative aspect-[4/3] w-full overflow-hidden bg-[color:var(--cb-surface-2)] sm:aspect-[16/10] lg:aspect-auto lg:min-h-[470px]"
            >
              {active.imageSrc ? (
                <Image
                  key={active.id}
                  src={active.imageSrc}
                  alt={active.name}
                  fill
                  sizes="(min-width: 1024px) 52vw, 100vw"
                  loading="eager"
                  className="object-cover"
                />
              ) : (
                <div
                  aria-hidden
                  className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--cb-primary)_16%,transparent),var(--cb-surface-2)_70%)]"
                />
              )}
            </div>
          </div>
        </article>

        <div
          ref={stripRef}
          role="group"
          aria-label="Featured project thumbnails"
          tabIndex={0}
          onTouchStart={holdAfterTouch}
          onWheel={(event) => {
            if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
              holdAfterTouch();
            }
          }}
          className="scrollbar-hide relative -mx-[var(--cb-space-20)] flex snap-x snap-mandatory scroll-px-[var(--cb-space-20)] gap-[var(--cb-space-12)] overflow-x-auto px-[var(--cb-space-20)] py-[var(--cb-space-4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] sm:mx-0 sm:pt-0 sm:scroll-px-0 sm:gap-[var(--cb-space-16)] sm:px-0"
        >
          {thumbnailSlides.map((item) => {
            const meta =
              item.sourceName === portfolioFeaturedName
                ? portfolioFeaturedCopy.thumbnailMeta
                : item.description;
            const selected = item.id === active.id;

            return (
            <button
              key={item.id}
              type="button"
              data-thumbnail-id={item.id}
              aria-controls="featured-project-panel"
              aria-label={`Show ${item.name}`}
              aria-current={selected ? "true" : undefined}
              onClick={() => {
                setActiveId(item.id);
                setAnnouncement(
                  featuredAnnouncement({
                    kind: "show",
                    prefix: portfolioFeaturedCopy.showingLabel,
                    name: item.name,
                  }),
                );
              }}
              className={cn(
                "group flex w-[44%] shrink-0 snap-start flex-col overflow-hidden rounded-[var(--cb-radius-12)] border text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-bg)] sm:w-[calc(50%-8px)] sm:rounded-[var(--cb-radius-16)] lg:w-[calc(25%-12px)]",
                selected
                  ? "border-[color:color-mix(in_srgb,var(--cb-primary)_65%,transparent)] bg-[color:color-mix(in_srgb,var(--cb-primary)_8%,var(--cb-surface-2))] ring-1 ring-[color:color-mix(in_srgb,var(--cb-primary)_35%,transparent)] sm:bg-[color:var(--cb-surface-2)]"
                  : "border-[color:var(--cb-border)] bg-[color:var(--cb-surface-2)] hover:border-[color:color-mix(in_srgb,var(--cb-primary)_45%,transparent)]",
              )}
            >
              <span className="relative block aspect-[16/10] w-full overflow-hidden bg-[color:var(--cb-surface)] sm:aspect-[2.05/1]">
                {item.imageSrc ? (
                  <Image
                    src={item.imageSrc}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 45vw"
                    loading="lazy"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--cb-primary)_16%,transparent),var(--cb-surface)_70%)]"
                  />
                )}
              </span>

              <span className="flex flex-1 flex-col gap-[var(--cb-space-4)] p-[var(--cb-space-12)] sm:p-[var(--cb-space-20)]">
                <span className="truncate text-sm font-semibold leading-5 text-[color:var(--cb-text)] sm:overflow-visible sm:whitespace-normal sm:text-[17px]">
                  {item.name}
                </span>
                <span className="hidden text-[13px] leading-4 text-[color:var(--cb-text-muted)] sm:line-clamp-1">
                  {meta}
                </span>
              </span>
            </button>
            );
          })}
        </div>

        <div
          className={cn(
            "flex items-center justify-center gap-[var(--cb-space-12)] sm:justify-end",
            !canAutoplay && "sm:hidden",
          )}
        >
          <div
            aria-hidden
            className="flex gap-[var(--cb-space-6)] sm:hidden"
          >
            {thumbnailSlides.map((item) => (
              <span
                key={item.id}
                className={cn(
                  "h-[6px] rounded-[var(--cb-radius-full)] transition-[width] duration-300 motion-reduce:transition-none",
                  item.id === active.id
                    ? "w-[18px] bg-[color:var(--cb-primary)]"
                    : "w-[6px] bg-[color:var(--cb-border)]",
                )}
              />
            ))}
          </div>

          {canAutoplay ? (
            <button
              type="button"
              aria-label={
                paused
                  ? portfolioFeaturedCopy.playLabel
                  : portfolioFeaturedCopy.pauseLabel
              }
              onClick={() => {
                if (!paused) {
                  setPaused(true);
                  return;
                }

                setPaused(false);
                setFocused(false);
                setTouched(false);
                touchPauseRef.current?.release();
              }}
              className="flex h-[var(--cb-size-36)] w-[var(--cb-size-36)] items-center justify-center rounded-[var(--cb-radius-full)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface-2)] text-[color:var(--cb-text-muted)] transition-colors duration-200 hover:border-[color:color-mix(in_srgb,var(--cb-primary)_45%,transparent)] hover:text-[color:var(--cb-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-bg)]"
            >
              {paused ? (
                <Play
                  aria-hidden
                  className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
                />
              ) : (
                <Pause
                  aria-hidden
                  className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
                />
              )}
            </button>
          ) : null}
        </div>
      </LandingContainer>
    </section>
  );
}
