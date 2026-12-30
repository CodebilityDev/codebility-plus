import { create } from "zustand";

interface KanbanMobileUiState {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  clearSearch: () => void;
}

export const useKanbanMobileUiStore = create<KanbanMobileUiState>((set) => ({
  searchQuery: "",
  setSearchQuery: (value) => set({ searchQuery: value }),
  clearSearch: () => set({ searchQuery: "" }),
}));
