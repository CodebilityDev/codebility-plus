"use client";

import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Search,
  ArrowRight,
  Settings,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@codevs/ui";

import { signOut } from "@/actions/global/auth-session";
import { Avatar } from "@/components/global/design-system/Avatar";
import { Button } from "@/components/global/design-system/Button";
import { IconButton } from "@/components/global/design-system/IconButton";
import { MenuGlyph } from "@/components/global/design-system/MenuGlyph";
import { NavItem } from "@/components/global/design-system/NavItem";
import { Wordmark } from "@/components/global/design-system/Wordmark";
import { LandingContainer } from "@/components/global/layout/LandingContainer";
import { landingNavLinks } from "@/constants/global/landing-chrome";
import { useNavUser } from "@/hooks/global/useNavUser";
import { clearNavUser } from "@/lib/global/nav-user-loader";
import { getMenuItems } from "@/utils/global/marketing";

export function LandingNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useNavUser();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [signingOut, setSigningOut] = React.useState(false);
  
  const [activeSection, setActiveSection] = React.useState<string>("home");

  // 1. Restored: Scroll lock and Escape key to close mobile menu
  React.useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  // 2. Restored: Auto-close when viewport reaches 1024px
  React.useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const handleChange = () => {
      if (media.matches) setMobileOpen(false);
    };

    media.addEventListener("change", handleChange);

    return () => media.removeEventListener("change", handleChange);
  }, []);

  // 3. Fixed: Sync state based on pathname AND hash changes
  React.useEffect(() => {
    const handleHashChange = () => {
      if (pathname === "/") {
        if (window.location.hash === "#people") {
          setActiveSection("about");
        } else {
          setActiveSection("home");
        }
      } else {
        setActiveSection(pathname.replace("/", ""));
      }
    };

    // Run on mount and pathname change
    handleHashChange();

    // Listen to hash changes (back button, manual typing)
    window.addEventListener("hashchange", handleHashChange);

    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [pathname]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      clearNavUser();
      setSigningOut(false);
      setMobileOpen(false);
    }
  };

  // Function called when a navbar link is clicked
  const handleNavClick = (href: string) => {
    if (href === "/") {
      setActiveSection("home");
    } else if (href === "/#people") {
      setActiveSection("about");
    } else {
      setActiveSection(href.replace("/", ""));
    }
    setMobileOpen(false);
  };

  // Updated isNavActive to fix the highlight issue and ESLint error
  const isNavActive = (href: string) => {
    // For Home: active only if on home path AND origin is home
    if (activeSection === "home" && pathname === "/") {
      return true;
    }

    // For About: active only if on home path AND origin is about AND the link is "/#people"
    if (activeSection === "about" && pathname === "/" && href === "/#people") {
      return true;
    }

    // For Services, CoDevs, Careers: active if pathname matches
    if (href === "/codevs") {
      return pathname.startsWith("/profiles") || pathname === "/codevs";
    }
    if (href === "/services") {
      return pathname === "/services" || pathname.startsWith("/services/");
    }

    return pathname === href;
  };

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = query.trim();
    router.push(value ? `/codevs?search=${encodeURIComponent(value)}` : "/codevs");
    setMobileOpen(false);
  };

  const displayName = user
    ? [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email
    : "";
  const initials = user
    ? [user.first_name.charAt(0), user.last_name.charAt(0)].filter(Boolean).join("") ||
      user.email.slice(0, 2)
    : "";
  const menuItems = user
    ? getMenuItems(
        user.application_status ?? "",
        user.role_id ?? 0,
        user.applicant,
      )
    : [];

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-[color:var(--cb-border)] bg-[color:color-mix(in_srgb,var(--cb-bg)_85%,transparent)] backdrop-blur-xl lg:sticky">
        <LandingContainer className="flex h-[var(--cb-size-64)] items-center gap-[var(--cb-space-16)]">
          <Link
            href="/"
            aria-label="Codebility home"
            prefetch={true}
            onClick={() => handleNavClick("/")}
            className="shrink-0 rounded-[var(--cb-radius-full)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-bg)]"
          >
            <Wordmark width={170} priority />
          </Link>

          <nav
            aria-label="Primary"
            className="mx-auto hidden items-center gap-[var(--cb-space-4)] rounded-[var(--cb-radius-full)] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] p-[var(--cb-space-4)] lg:flex"
          >
            {landingNavLinks.map((link) => (
              <NavItem
                key={link.href}
                asChild
                active={isNavActive(link.href)}
              >
                <Link 
                  href={link.href} 
                  onClick={() => handleNavClick(link.href)}
                >
                  {link.label}
                </Link>
              </NavItem>
            ))}
            <form
              onSubmit={handleSearch}
              className="ml-[var(--cb-space-4)] hidden h-[var(--cb-size-36)] w-[210px] items-center gap-[var(--cb-space-8)] rounded-[var(--cb-radius-full)] px-[var(--cb-space-12)] focus-within:border-[color:var(--cb-primary)] focus-within:ring-2 focus-within:ring-[color:var(--cb-focus-glow)] xl:flex"
            >
              <Search className="h-[var(--cb-size-16)] w-[var(--cb-size-16)] shrink-0 text-[color:var(--cb-text-decorative)]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search developers..."
                aria-label="Search developers"
                className="min-w-0 flex-1 bg-transparent text-xs text-[color:var(--cb-text)] outline-none placeholder:text-[color:var(--cb-text-muted)]"
              />
            </form>
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-[var(--cb-space-8)] lg:ml-0">
            {user ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger className="hidden items-center gap-[var(--cb-space-8)] rounded-[var(--cb-radius-full)] border border-[color:color-mix(in_srgb,var(--cb-white)_14%,transparent)] bg-[color:var(--cb-glass)] py-[var(--cb-space-4)] pl-[var(--cb-space-4)] pr-[var(--cb-space-8)] text-left transition-colors hover:bg-[color:var(--cb-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] lg:flex">
                  <Avatar
                    initials={initials}
                    src={user.image_url ?? undefined}
                    alt={displayName}
                    size={32}
                  />
                  <span className="max-w-[120px] truncate text-xs font-medium text-[color:var(--cb-text)]">
                    {user.first_name}
                  </span>
                  <ChevronDown className="h-[var(--cb-size-14)] w-[var(--cb-size-14)] text-[color:var(--cb-text-muted)]" />
                </DropdownMenuTrigger>

                <DropdownMenuContent
                  align="end"
                  sideOffset={10}
                  className="w-64 rounded-[var(--cb-radius-16)] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] p-[var(--cb-space-8)] text-[color:var(--cb-text)] shadow-2xl"
                >
                  <DropdownMenuLabel className="flex items-center gap-[var(--cb-space-8)] px-[var(--cb-space-8)] py-[var(--cb-space-8)]">
                    <Avatar
                      initials={initials}
                      src={user.image_url ?? undefined}
                      alt={displayName}
                      size={40}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {displayName}
                      </span>
                      <span className="block truncate text-xs text-[color:var(--cb-text-muted)]">
                        {user.email}
                      </span>
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="my-[var(--cb-space-4)] bg-[color:var(--cb-border)]" />
                  {menuItems.map((item) => {
                    const Icon = item.icon;

                    return (
                      <DropdownMenuItem
                        key={item.label}
                        asChild
                        className="flex cursor-pointer items-center gap-[var(--cb-space-8)] rounded-[var(--cb-radius-8)] px-[var(--cb-space-8)] py-[var(--cb-space-8)] text-sm focus:bg-[color:var(--cb-surface-hover)]"
                      >
                        <Link href={item.href} className="flex items-center gap-[var(--cb-space-8)]">
                          <Icon className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]" />
                          {item.label}
                        </Link>
                      </DropdownMenuItem>
                    );
                  })}
                  <DropdownMenuItem
                    disabled={signingOut}
                    onSelect={(event) => {
                      event.preventDefault();
                      void handleSignOut();
                    }}
                    className="flex cursor-pointer items-center gap-[var(--cb-space-8)] rounded-[var(--cb-radius-8)] px-[var(--cb-space-8)] py-[var(--cb-space-8)] text-sm focus:bg-[color:var(--cb-surface-hover)]"
                  >
                    <LogOut className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]" />
                    {signingOut ? "Signing out..." : "Sign out"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="hidden lg:inline-flex"
              >
                <Link href="/auth/sign-in">Sign in</Link>
              </Button>
            )}

            <Button
              asChild
              size="sm"
              className="hidden px-[var(--cb-space-16)] lg:inline-flex"
            >
              <Link href="/#contact">
                Book a Call
                <ArrowRight className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]" />
              </Link>
            </Button>

            <IconButton
              label={mobileOpen ? "Close menu" : "Open menu"}
              variant="outline"
              className="h-[var(--cb-size-44)] w-[var(--cb-size-44)] lg:hidden"
              aria-expanded={mobileOpen}
              aria-controls="mobile-menu"
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? (
                <X className="h-[var(--cb-size-18)] w-[var(--cb-size-18)]" />
              ) : (
                <MenuGlyph />
              )}
            </IconButton>
          </div>
        </LandingContainer>
      </header>

      <div aria-hidden className="h-[var(--cb-size-64)] lg:hidden" />

      {mobileOpen ? (
        <div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 top-[var(--cb-size-64)] z-40 overflow-y-auto overscroll-contain bg-[color:var(--cb-bg)] lg:hidden"
        >
          <LandingContainer className="flex flex-col gap-[var(--cb-space-16)] py-[var(--cb-space-16)]">
            {user ? (
              <div className="flex items-center gap-[var(--cb-space-12)] rounded-[var(--cb-radius-16)] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] p-[var(--cb-space-12)]">
                <Avatar
                  initials={initials}
                  src={user.image_url ?? undefined}
                  alt={displayName}
                  size={44}
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-[color:var(--cb-text)]">
                    {displayName}
                  </span>
                  <span className="block truncate text-xs text-[color:var(--cb-text-muted)]">
                    {user.email}
                  </span>
                </span>
              </div>
            ) : null}

            <nav aria-label="Mobile" className="flex flex-col gap-[var(--cb-space-4)]">
              {landingNavLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => handleNavClick(link.href)}
                  className={
                    "flex h-[var(--cb-size-44)] items-center rounded-[var(--cb-radius-full)] px-[var(--cb-space-16)] text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] " +
                    (isNavActive(link.href)
                      ? "bg-[color:var(--cb-panel)] text-[color:var(--cb-text)]"
                      : "text-[color:var(--cb-text-secondary)] hover:bg-[color:var(--cb-glass)] hover:text-[color:var(--cb-text)]")
                  }
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <form
              onSubmit={handleSearch}
              className="flex h-[var(--cb-size-44)] items-center gap-[var(--cb-space-8)] rounded-[var(--cb-radius-full)] border border-[color:var(--cb-border)] bg-[color:var(--cb-glass)] px-[var(--cb-space-16)] focus-within:border-[color:var(--cb-primary)] focus-within:ring-2 focus-within:ring-[color:var(--cb-focus-glow)]"
            >
              <Search className="h-[var(--cb-size-16)] w-[var(--cb-size-16)] shrink-0 text-[color:var(--cb-text-decorative)]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search developers..."
                aria-label="Search developers"
                className="min-w-0 flex-1 bg-transparent text-sm text-[color:var(--cb-text)] outline-none placeholder:text-[color:var(--cb-text-muted)]"
              />
            </form>
            <div className="grid grid-cols-2 gap-[var(--cb-space-8)]">
              {user ? (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/home" onClick={() => setMobileOpen(false)}>
                      <LayoutDashboard className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]" />
                      Dashboard
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/home/account-settings" onClick={() => setMobileOpen(false)}>
                      <Settings className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]" />
                      Settings
                    </Link>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                    className="col-span-2"
                  >
                    <LogOut className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]" />
                    {signingOut ? "Signing out..." : "Sign out"}
                  </Button>
                </>
              ) : (
                <Button asChild variant="outline" size="sm">
                  <Link href="/auth/sign-in" onClick={() => setMobileOpen(false)}>
                    Sign in
                  </Link>
                </Button>
              )}
              <Button asChild size="sm" className={user ? "col-span-2" : undefined}>
                <Link href="/#contact" onClick={() => setMobileOpen(false)}>
                  Book a Call
                </Link>
              </Button>
            </div>
          </LandingContainer>
        </div>
      ) : null}
    </>
  );
}
