import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";

export interface AssistantTheme {
  launcher: string;
  panel: string;
  header: string;
  title: string;
  muted: string;
  close: string;
  userBubble: string;
  assistantBubble: string;
  suggestion: string;
  composer: string;
  input: string;
  send: string;
  error: string;
  notice: string;
  tool: string;
  toolTitle: string;
  approve: string;
  deny: string;
  pre: string;
}

export const assistantTheme: Record<AssistantVariant, AssistantTheme> = {
  public: {
    launcher:
      "bg-[color:var(--cb-primary)] text-[color:var(--cb-text-on-action)] shadow-[0_18px_45px_rgba(151,71,255,0.45)] hover:bg-[color:var(--cb-primary-hover)] focus-visible:ring-[color:var(--cb-ring)] focus-visible:ring-offset-[color:var(--cb-bg)]",
    panel:
      "rounded-[var(--cb-radius-24)] border-[color:var(--cb-border)] bg-[color:var(--cb-surface)] text-[color:var(--cb-text)] shadow-[0_28px_80px_rgba(0,0,0,0.6)]",
    header: "border-[color:var(--cb-border)]",
    title: "text-[color:var(--cb-text)]",
    muted: "text-[color:var(--cb-text-muted)]",
    close:
      "text-[color:var(--cb-text-secondary)] hover:bg-[color:var(--cb-surface-hover)] hover:text-[color:var(--cb-text)] focus-visible:ring-[color:var(--cb-ring)]",
    userBubble:
      "bg-[color:var(--cb-primary)] text-[color:var(--cb-text-on-action)]",
    assistantBubble:
      "bg-[color:var(--cb-surface-raised)] text-[color:var(--cb-text)]",
    suggestion:
      "border-[color:var(--cb-border)] bg-[color:var(--cb-glass)] text-[color:var(--cb-text-secondary)] hover:bg-[color:var(--cb-surface-hover)] hover:text-[color:var(--cb-text)] focus-visible:ring-[color:var(--cb-ring)]",
    composer:
      "border-[color:var(--cb-border)] bg-[color:var(--cb-surface-raised)]",
    input:
      "text-[color:var(--cb-text)] placeholder:text-[color:var(--cb-text-muted)]",
    send:
      "bg-[color:var(--cb-primary)] text-[color:var(--cb-text-on-action)] hover:bg-[color:var(--cb-primary-hover)] disabled:bg-[color:var(--cb-surface-hover)] disabled:text-[color:var(--cb-text-muted)] focus-visible:ring-[color:var(--cb-ring)]",
    error:
      "border-[color:var(--cb-danger-border)] bg-[color:var(--cb-danger-bg)] text-[color:var(--cb-danger-text)]",
    notice:
      "border-[color:var(--cb-border)] bg-[color:var(--cb-surface-raised)] text-[color:var(--cb-text-secondary)]",
    tool: "border-[color:var(--cb-border)] bg-[color:var(--cb-glass)]",
    toolTitle: "text-[color:var(--cb-text-secondary)]",
    approve:
      "bg-[color:var(--cb-primary)] text-[color:var(--cb-text-on-action)] hover:bg-[color:var(--cb-primary-hover)]",
    deny:
      "border border-[color:var(--cb-border)] text-[color:var(--cb-text-secondary)] hover:bg-[color:var(--cb-surface-hover)]",
    pre: "bg-[color:var(--cb-bg)] text-[color:var(--cb-text-secondary)]",
  },
  member: {
    launcher:
      "bg-gradient-to-br from-customViolet-100 to-customBlue-500 text-white shadow-lg hover:opacity-90 focus-visible:ring-customBlue-100 focus-visible:ring-offset-white dark:focus-visible:ring-offset-gray-950",
    panel:
      "rounded-2xl border-gray-200 bg-white text-gray-900 shadow-2xl dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100",
    header: "border-gray-200 dark:border-gray-800",
    title: "text-gray-900 dark:text-gray-100",
    muted: "text-gray-500 dark:text-gray-400",
    close:
      "text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-customBlue-100 dark:text-gray-400 dark:hover:bg-gray-900 dark:hover:text-gray-100",
    userBubble:
      "bg-gradient-to-br from-customViolet-100 to-customBlue-500 text-white",
    assistantBubble:
      "bg-gray-100 text-gray-900 dark:bg-gray-900 dark:text-gray-100",
    suggestion:
      "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 focus-visible:ring-customBlue-100 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white",
    composer:
      "border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900",
    input: "text-gray-900 placeholder:text-gray-500 dark:text-gray-100",
    send:
      "bg-customBlue-500 text-white hover:bg-customViolet-100 disabled:bg-gray-200 disabled:text-gray-400 focus-visible:ring-customBlue-100 dark:disabled:bg-gray-800 dark:disabled:text-gray-600",
    error:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
    notice:
      "border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300",
    tool: "border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900",
    toolTitle: "text-gray-700 dark:text-gray-300",
    approve: "bg-customBlue-500 text-white hover:bg-customViolet-100",
    deny:
      "border border-gray-300 text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800",
    pre: "bg-white text-gray-600 dark:bg-gray-950 dark:text-gray-300",
  },
};
