"use client";

import type { FormEvent } from "react";
import { useState } from "react";

import { Button } from "@/components/global/ui/button";
import { useModal } from "@/hooks/global/use-modal";

import { Input } from "@codevs/ui/input";
import { Label } from "@codevs/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@codevs/ui/sheet";

function readField(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === "string" ? value : "";
}

export default function SprintCreateDrawer() {
  const modal = useModal();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    void readField(formData, "name");
    setName("");
    setStartDate("");
    setEndDate("");
    modal.onClose();
  }

  return (
    <Sheet
      open={modal.isOpen}
      onOpenChange={(next) => {
        if (!next) modal.onClose();
      }}
    >
      <SheetContent
        side="right"
        className="flex flex-col gap-[var(--cb-space-20)] border-l border-[color:var(--cb-border)] bg-[color:var(--cb-surface-solid)] text-[color:var(--cb-text)] [&>button:last-of-type]:inline-flex [&>button:last-of-type]:h-8 [&>button:last-of-type]:w-8 [&>button:last-of-type]:items-center [&>button:last-of-type]:justify-center [&>button:last-of-type]:rounded-[var(--cb-radius-full)] [&>button:last-of-type]:border [&>button:last-of-type]:border-[color:var(--cb-border)] [&>button:last-of-type]:text-[color:var(--cb-text-secondary)] [&>button:last-of-type]:hover:bg-[color:var(--cb-surface-hover)] [&>button:last-of-type]:hover:text-[color:var(--cb-text)]"
      >
        <SheetHeader>
          <SheetTitle className="text-[20px] font-semibold text-[color:var(--cb-text)]">
            New sprint
          </SheetTitle>
        </SheetHeader>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-[var(--cb-space-16)]"
        >
          <div className="flex flex-col gap-[var(--cb-space-8)]">
            <Label
              htmlFor="sprint-name"
              className="text-[14px] font-medium text-[color:var(--cb-text-secondary)]"
            >
              Name
            </Label>
            <Input
              id="sprint-name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sprint name"
              className="h-[var(--cb-size-44)] rounded-[var(--cb-radius-12)] border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text)] placeholder:text-[color:var(--cb-text-muted)] focus-visible:ring-[color:var(--cb-focus-ring)]"
            />
          </div>

          <div className="flex flex-col gap-[var(--cb-space-8)]">
            <Label
              htmlFor="sprint-start"
              className="text-[14px] font-medium text-[color:var(--cb-text-secondary)]"
            >
              Start date
            </Label>
            <Input
              id="sprint-start"
              name="startAt"
              type="text"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              placeholder="mm/dd/yyyy"
              className="h-[var(--cb-size-44)] rounded-[var(--cb-radius-12)] border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text)] placeholder:text-[color:var(--cb-text-muted)] focus-visible:ring-[color:var(--cb-focus-ring)]"
            />
          </div>

          <div className="flex flex-col gap-[var(--cb-space-8)]">
            <Label
              htmlFor="sprint-end"
              className="text-[14px] font-medium text-[color:var(--cb-text-secondary)]"
            >
              End date
            </Label>
            <Input
              id="sprint-end"
              name="endAt"
              type="text"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              placeholder="mm/dd/yyyy"
              className="h-[var(--cb-size-44)] rounded-[var(--cb-radius-12)] border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text)] placeholder:text-[color:var(--cb-text-muted)] focus-visible:ring-[color:var(--cb-focus-ring)]"
            />
          </div>

          <Button
            type="submit"
            className="mt-[var(--cb-space-8)] h-[var(--cb-size-44)] w-full rounded-[var(--cb-radius-12)] bg-[color:var(--cb-primary)] text-[14px] font-semibold text-[color:var(--cb-text-on-action)] hover:bg-[color:var(--cb-primary-hover)] focus-visible:ring-[color:var(--cb-focus-ring)]"
          >
            Create sprint
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}