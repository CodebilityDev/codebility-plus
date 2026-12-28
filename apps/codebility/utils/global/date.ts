export function formatNdaDate(date: Date = new Date()): string {
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

export function formatShortDate(value: string | null): string {
  if (!value) return "\u2014";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "\u2014";

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

export function formatDateRange(
  start: string | null,
  end: string | null,
): string | null {
  if (start && end) {
    return `${formatShortDate(start)} \u2013 ${formatShortDate(end)}`;
  }
  if (start) return formatShortDate(start);
  if (end) return formatShortDate(end);
  return null;
}
