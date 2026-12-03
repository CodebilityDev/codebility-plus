import "server-only";

import {
  createStrategyCall,
  getStrategyCallAvailability,
} from "@/actions/global/strategy-call";
import { strategyCallTimes } from "@/constants/global/strategy-call";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import {
  getUpcomingStrategyCallDays,
  isStrategyCallDate,
} from "@/utils/global/strategy-call";

export interface PublicCallDay {
  date: string;
  weekday: string;
  day: string;
  times: string[];
}

export interface PublicCallBooking {
  name: string;
  email: string;
  date: string;
  time: string;
  meetingLink: string | null;
  eventUrl: string | null;
}

const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function isBookableDate(date: string): boolean {
  if (!isStrategyCallDate(date)) return false;

  const tomorrow = new Date(Date.now() + PHT_OFFSET_MS + DAY_MS)
    .toISOString()
    .slice(0, 10);

  return date >= tomorrow;
}

function openTimes(unavailable: string[]): string[] {
  return strategyCallTimes.filter((time) => !unavailable.includes(time));
}

function isAvailabilityError(
  result: { unavailable?: string[] } | { error?: string },
): result is { error: string } {
  return "error" in result && typeof result.error === "string";
}

export async function listPublicCallSlots(
  date?: string,
): Promise<PublicCallDay[]> {
  if (date) {
    if (!isBookableDate(date)) {
      throw new AssistantToolError(
        "VALIDATION_FAILED",
        "Choose a weekday from tomorrow up to 60 days out.",
      );
    }

    const availability = await getStrategyCallAvailability(date);

    if (isAvailabilityError(availability)) {
      throw new AssistantToolError("INTERNAL", availability.error);
    }

    return [
      {
        date,
        weekday: "",
        day: String(Number(date.slice(8, 10))),
        times: openTimes(availability.unavailable),
      },
    ];
  }

  const days = getUpcomingStrategyCallDays(5);

  return Promise.all(
    days.map(async (day) => {
      const availability = await getStrategyCallAvailability(day.isoDate);

      if (isAvailabilityError(availability)) {
        throw new AssistantToolError("INTERNAL", availability.error);
      }

      return {
        date: day.isoDate,
        weekday: day.weekday,
        day: day.day,
        times: openTimes(availability.unavailable),
      };
    }),
  );
}

export async function bookPublicCall(input: {
  name: string;
  email: string;
  date: string;
  time: (typeof strategyCallTimes)[number];
  details?: string;
}): Promise<PublicCallBooking> {
  if (!isBookableDate(input.date)) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "Choose a weekday from tomorrow up to 60 days out.",
    );
  }

  const result = await createStrategyCall({
    name: input.name,
    email: input.email,
    budget: "Not specified",
    needs: [],
    details: input.details ?? "",
    appointmentDate: input.date,
    appointmentTime: input.time,
  });

  if ("error" in result && result.error) {
    const taken = result.error.toLowerCase().includes("taken");

    throw new AssistantToolError(
      taken ? "CONFLICT_VERSION" : "INTERNAL",
      result.error,
    );
  }

  if (!("success" in result) || !result.success) {
    throw new AssistantToolError(
      "INTERNAL",
      "We could not book the call. Please try another slot.",
    );
  }

  return {
    name: input.name,
    email: input.email,
    date: input.date,
    time: input.time,
    meetingLink: result.meetingLink ?? null,
    eventUrl: result.eventUrl ?? null,
  };
}
