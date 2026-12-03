import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createStrategyCall: vi.fn(),
  getStrategyCallAvailability: vi.fn(),
}));

vi.mock("@/actions/global/strategy-call", () => ({
  createStrategyCall: mocks.createStrategyCall,
  getStrategyCallAvailability: mocks.getStrategyCallAvailability,
}));

import {
  bookPublicCall,
  listPublicCallSlots,
} from "@/lib/global/assistant/public-booking";

function futureWeekday(): string {
  const cursor = new Date(Date.now() + 8 * 60 * 60 * 1000 + 3 * 24 * 60 * 60 * 1000);

  while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return cursor.toISOString().slice(0, 10);
}

describe("public booking", () => {
  it("returns only the open times for a day", async () => {
    mocks.getStrategyCallAvailability.mockResolvedValue({
      unavailable: ["9:00 AM", "3:30 PM"],
    });

    const [day] = await listPublicCallSlots(futureWeekday());

    expect(day?.times).toEqual(["10:30 AM", "1:00 PM"]);
  });

  it("books a confirmed slot with the visitor's details", async () => {
    mocks.createStrategyCall.mockResolvedValue({
      success: true,
      id: "call-1",
      meetingLink: "https://meet.google.com/abc-defg-hij",
      eventUrl: null,
    });

    const booking = await bookPublicCall({
      name: "Ada Lovelace",
      email: "ada@example.com",
      date: futureWeekday(),
      time: "10:30 AM",
    });

    expect(booking.meetingLink).toBe("https://meet.google.com/abc-defg-hij");
    expect(mocks.createStrategyCall).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Ada Lovelace",
        email: "ada@example.com",
        appointmentTime: "10:30 AM",
      }),
    );
  });

  it("surfaces a taken slot instead of claiming a booking", async () => {
    mocks.createStrategyCall.mockResolvedValue({
      error: "That time was just taken. Please choose another slot.",
    });

    await expect(
      bookPublicCall({
        name: "Ada Lovelace",
        email: "ada@example.com",
        date: futureWeekday(),
        time: "10:30 AM",
      }),
    ).rejects.toThrow("taken");
  });
});
