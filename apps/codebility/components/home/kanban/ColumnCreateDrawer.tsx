"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import { Check } from "lucide-react";

import { Button } from "@/components/global/ui/button";
import { useModal } from "@/hooks/global/use-modal";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import {
  COLUMN_COLORS,
  getColumnColorLabel,
  getColumnColorSwatchBackground,
  normalizeColumnColor,
} from "@/constants/home/kanban/column-colors";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";

import { Input } from "@codevs/ui/input";
import { Label } from "@codevs/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@codevs/ui/sheet";

function readId(data: unknown, key: string): string | null {
  if (typeof data !== "object" || data === null) return null;

  const value = (data as Record<string, unknown>)[key];

  return typeof value === "string" && value.length > 0 ? value : null;
}

function readField(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === "string" ? value : "";
}

export default function ColumnCreateDrawer() {
  const modal = useModal();
  const api = useKanbanStoreApi();
  const { renameColumn, confirmDeleteColumn } = useColumnActions();

  const columnId = readId(modal.data, "columnId");
  const column = useKanbanStore((state) =>
    columnId ? state.columnsById[columnId] : undefined,
  );
  const [color, setColor] = useState(() =>
    normalizeColumnColor(column?.color),
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const name = readField(new FormData(form), "name").trim();

    if (name.length === 0) return;

    form.reset();
    modal.onClose();

    if (columnId) {
      await renameColumn(columnId, name, color);
      return;
    }

    void api.createColumn(name, color);
  }

  function handleDelete() {
    if (!columnId) return;

    confirmDeleteColumn(columnId);
  }

  return (
    <Sheet
      open={modal.isOpen}
      onOpenChange={(next) => {
        if (!next) modal.onClose();
      }}
    >
      <SheetContent side="right" className="flex flex-col gap-4">
        <SheetHeader>
          <SheetTitle>{columnId ? "Edit column" : "New column"}</SheetTitle>
        </SheetHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="column-name">Name</Label>
            <Input
              id="column-name"
              name="name"
              defaultValue={column?.name ?? ""}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Column Color</Label>
            <div
              role="radiogroup"
              aria-label="Column color"
              className="flex flex-wrap items-center gap-2"
            >
              {COLUMN_COLORS.map((option) => {
                const selected = color === option.id;

                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`${option.label} column color`}
                    title={option.label}
                    onClick={() => setColor(option.id)}
                    style={{
                      background: getColumnColorSwatchBackground(option.id),
                    }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border border-gray-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] data-[selected=true]:border-[color:var(--cb-white)] data-[selected=true]:ring-2 data-[selected=true]:ring-[color:var(--cb-focus-border)] data-[selected=true]:ring-offset-2 data-[selected=true]:ring-offset-white dark:border-[color:var(--cb-panel-field-border)] dark:data-[selected=true]:ring-offset-[color:var(--cb-panel-bg)]"
                    data-selected={selected}
                  >
                    {selected ? (
                      <Check
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[color:var(--cb-white)]"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <span className="text-[12px] leading-4 text-gray-500 dark:text-[color:var(--cb-w60)]">
              {getColumnColorLabel(color)}
            </span>
          </div>
          {columnId ? (
            <Button type="button" variant="destructive" onClick={handleDelete}>
              Delete column
            </Button>
          ) : null}
          <Button type="submit">
            {columnId ? "Save column" : "Create column"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
