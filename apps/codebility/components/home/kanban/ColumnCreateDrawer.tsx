"use client";

import type { FormEvent } from "react";
import { useState } from "react";

import { toast } from "sonner";

import { Button } from "@/components/global/ui/button";
import { useModal } from "@/hooks/global/use-modal";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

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
  const { createColumn, renameColumn, confirmDeleteColumn } =
    useColumnActions();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const boardId = readId(modal.data, "boardId");
  const columnId = readId(modal.data, "columnId");
  const column = useKanbanStore((state) =>
    columnId ? state.columnsById[columnId] : undefined,
  );

  if (boardId === null) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const name = readField(new FormData(form), "name").trim();

    if (name.length === 0 || !boardId) return;

    if (columnId) {
      form.reset();
      modal.onClose();
      await renameColumn(columnId, name);
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      await createColumn(boardId, name);
      form.reset();
      modal.onClose();
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : "Could not create the column.";

      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleDelete() {
    if (!columnId) return;

    confirmDeleteColumn(columnId);
  }

  return (
    <Sheet
      open={modal.isOpen}
      onOpenChange={(next) => {
        if (!next) {
          setError(null);
          modal.onClose();
        }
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
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {columnId ? (
            <Button type="button" variant="destructive" onClick={handleDelete}>
              Delete column
            </Button>
          ) : null}
          <Button type="submit" disabled={submitting}>
            {columnId ? "Save column" : "Create column"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
