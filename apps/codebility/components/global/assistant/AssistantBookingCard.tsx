"use client";

import { cn } from "@codevs/ui";
import { CalendarCheck2, Video } from "lucide-react";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";
import { formatStrategyCallDate } from "@/utils/global/strategy-call";

export interface AssistantBooking {
  name: string;
  email: string;
  date: string;
  time: string;
  meetingLink: string | null;
  eventUrl: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readBookingOutput(output: unknown): AssistantBooking | null {
  if (!isRecord(output)) return null;

  const data = isRecord(output.data) ? output.data : output;
  const booking = isRecord(data.booking) ? data.booking : data;

  const date = typeof booking.date === "string" ? booking.date.trim() : "";
  const time = typeof booking.time === "string" ? booking.time.trim() : "";

  if (!date || !time) return null;

  return {
    name: typeof booking.name === "string" ? booking.name : "",
    email: typeof booking.email === "string" ? booking.email : "",
    date,
    time,
    meetingLink:
      typeof booking.meetingLink === "string" && booking.meetingLink
        ? booking.meetingLink
        : null,
    eventUrl:
      typeof booking.eventUrl === "string" && booking.eventUrl
        ? booking.eventUrl
        : null,
  };
}

export function AssistantBookingCard({
  booking,
  variant,
  className,
}: {
  booking: AssistantBooking;
  variant: AssistantVariant;
  className?: string;
}) {
  const meeting = booking.meetingLink
    ? resolveAssistantLinkHref(booking.meetingLink)
    : null;

  return (
    <div
      className={cn(
        "w-full max-w-[92%] overflow-hidden rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.06] text-white shadow-[0_18px_50px_-30px_rgba(16,185,129,0.6)]",
        className,
      )}
      data-assistant-booking={variant}
    >
      <div className="flex items-center gap-3 border-b border-emerald-400/15 px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
          <CalendarCheck2 className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-emerald-300/80">
            Meeting booked
          </p>
          <p className="text-sm font-semibold leading-5">
            {formatStrategyCallDate(booking.date)}
          </p>
          <p className="text-xs leading-5 text-white/55">{booking.time} PHT</p>
        </div>
      </div>

      <div className="space-y-1.5 px-4 py-3 text-xs leading-5 text-white/65">
        <p>30 minutes, free, over Google Meet.</p>
        {booking.email ? (
          <p>
            A calendar invitation is on its way to{" "}
            <span className="text-white/85">{booking.email}</span>.
          </p>
        ) : null}
      </div>

      {meeting ? (
        <div className="px-4 pb-4">
          <a
            href={meeting.href}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-9 items-center gap-2 rounded-full bg-white/[0.08] px-4 text-xs font-medium text-white transition-colors hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Video className="h-3.5 w-3.5" aria-hidden />
            Join Google Meet
          </a>
        </div>
      ) : null}
    </div>
  );
}
