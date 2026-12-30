export function getAssistantLauncherPositionClass(mobileBottomOffset: boolean) {
  return mobileBottomOffset
    ? "mobile:bottom-[calc(4.75rem+env(safe-area-inset-bottom))]"
    : "mobile:bottom-[calc(0.5rem+env(safe-area-inset-bottom))]";
}
