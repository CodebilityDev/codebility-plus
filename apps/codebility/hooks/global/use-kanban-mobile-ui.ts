import { create } from "zustand";

export type KanbanMobileCreateAction =
  | { kind: "sprint"; projectId: string }
  | { kind: "board" };

interface KanbanMobileUiState {
  searchQuery: string;
  selectedColumnId: string | null;
  mobileCreateAction: KanbanMobileCreateAction | null;
  setSearchQuery: (value: string) => void;
  clearSearch: () => void;
  setSelectedColumnId: (value: string | null) => void;
  setMobileCreateAction: (value: KanbanMobileCreateAction | null) => void;
}

export const useKanbanMobileUiStore = create<KanbanMobileUiState>((set) => ({
  searchQuery: "",
  selectedColumnId: null,
  mobileCreateAction: null,
  setSearchQuery: (value) => set({ searchQuery: value }),
  clearSearch: () => set({ searchQuery: "" }),
  setSelectedColumnId: (value) => set({ selectedColumnId: value }),
  setMobileCreateAction: (value) => set({ mobileCreateAction: value }),
}));
