export const ASSISTANT_MOBILE_QUERY =
  "(min-width: 300px) and (max-width: 639px)";

export const ASSISTANT_MOBILE_FULLSCREEN_CLASS =
  "mobile:inset-0 mobile:z-[70] mobile:h-[100dvh] mobile:w-full mobile:max-w-none mobile:rounded-none mobile:border-0 mobile:pb-[env(safe-area-inset-bottom)] mobile:pt-[env(safe-area-inset-top)]";

export function shouldShowAssistantLauncher({
  compact,
  open,
}: {
  compact: boolean;
  open: boolean;
}) {
  return !compact || !open;
}

export function isAssistantMobileModal({
  compact,
  embedded,
  closable,
}: {
  compact: boolean;
  embedded: boolean;
  closable: boolean;
}) {
  return compact && !embedded && closable;
}

export const ASSISTANT_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function getAssistantFocusableElements(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>(ASSISTANT_FOCUSABLE_SELECTOR),
  ).filter((element) => {
    if (element.closest("[hidden], [aria-hidden='true'], [inert]")) {
      return false;
    }

    const style = window.getComputedStyle(element);

    return style.display !== "none" && style.visibility !== "hidden";
  });
}
