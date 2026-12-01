import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";

export interface AssistantTheme {
  launcher: string;
  launcherHud: string;
  closeBadge: string;
  panel: string;
  header: string;
  portrait: string;
  title: string;
  muted: string;
  status: string;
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
  cornerPrimary: string;
  cornerSecondary: string;
}

export const assistantTheme: Record<AssistantVariant, AssistantTheme> = {
  public: {
    launcher:
      "border-[#a78bfa]/70 bg-[#05070c] text-[#f5f3ff] shadow-[0_0_26px_rgba(167,139,250,0.4)] hover:shadow-[0_0_34px_rgba(167,139,250,0.6)] focus-visible:ring-[#a78bfa] focus-visible:ring-offset-[#05070c]",
    launcherHud: "border-[#e879f9]/80 shadow-[0_0_16px_rgba(232,121,249,0.45)]",
    closeBadge: "border-[#e879f9]/70 bg-[#05070c] text-[#f5d0fe]",
    panel:
      "border-[#a78bfa]/55 bg-[#05070c] text-[#f4f1ff] shadow-[0_28px_80px_rgba(0,0,0,0.8),0_0_42px_rgba(167,139,250,0.18)]",
    header: "border-[#a78bfa]/35 bg-[#0a0818]",
    portrait:
      "border-[#e879f9]/70 bg-[#04030a] shadow-[0_0_18px_rgba(232,121,249,0.25)]",
    title: "text-[#f4f1ff]",
    muted: "text-[#b3a9d6]",
    status: "text-[#c4b5fd]",
    close:
      "text-[#c4b5fd] hover:bg-[#171235] hover:text-[#f4f1ff] focus-visible:ring-[#a78bfa]",
    userBubble: "border border-[#a78bfa]/40 bg-[#241a52] text-[#f4f1ff]",
    assistantBubble: "border border-[#a78bfa]/20 bg-[#0c0a1c] text-[#f4f1ff]",
    suggestion:
      "border border-[#a78bfa]/40 bg-[#110d26] text-[#d6c9ff] hover:border-[#a78bfa]/80 hover:bg-[#1a1438] hover:text-[#f4f1ff] focus-visible:ring-[#a78bfa]",
    composer: "border-[#a78bfa]/35 bg-[#0a0818]",
    input: "text-[#f4f1ff] placeholder:text-[#8a7fb5]",
    send:
      "bg-[#a78bfa] text-[#120a26] hover:bg-[#c4b5fd] disabled:bg-[#211a3a] disabled:text-[#7c6fa6] focus-visible:ring-[#a78bfa]",
    error: "border-[#f87171]/50 bg-[#2a0d16] text-[#fecaca]",
    notice: "border-[#fbbf24]/40 bg-[#221a08] text-[#fde68a]",
    tool: "border-[#a78bfa]/25 bg-[#0b0919]",
    toolTitle: "text-[#d6c9ff]",
    approve:
      "bg-[#a78bfa] text-[#120a26] hover:bg-[#c4b5fd] focus-visible:ring-[#a78bfa]",
    deny:
      "border border-[#a78bfa]/30 text-[#c4b5fd] hover:bg-[#171235] hover:text-[#f4f1ff] focus-visible:ring-[#a78bfa]",
    pre: "bg-[#030208] text-[#b3a9d6]",
    cornerPrimary: "border-[#a78bfa]",
    cornerSecondary: "border-[#e879f9]",
  },
  member: {
    launcher:
      "border-[#22d3ee]/70 bg-[#05070c] text-[#eafcff] shadow-[0_0_26px_rgba(34,211,238,0.4)] hover:shadow-[0_0_34px_rgba(34,211,238,0.6)] focus-visible:ring-[#22d3ee] focus-visible:ring-offset-[#05070c]",
    launcherHud: "border-[#ff2cd4]/80 shadow-[0_0_16px_rgba(255,44,212,0.45)]",
    closeBadge: "border-[#ff2cd4]/70 bg-[#05070c] text-[#ffd6f6]",
    panel:
      "border-[#22d3ee]/55 bg-[#05070c] text-[#e9f9ff] shadow-[0_28px_80px_rgba(0,0,0,0.8),0_0_42px_rgba(34,211,238,0.18)]",
    header: "border-[#22d3ee]/35 bg-[#071019]",
    portrait:
      "border-[#ff2cd4]/70 bg-[#04060b] shadow-[0_0_18px_rgba(255,44,212,0.28)]",
    title: "text-[#eafcff]",
    muted: "text-[#92b6c7]",
    status: "text-[#22d3ee]",
    close:
      "text-[#8fd8e8] hover:bg-[#0d1b26] hover:text-[#eafcff] focus-visible:ring-[#22d3ee]",
    userBubble: "border border-[#22d3ee]/40 bg-[#0b2b38] text-[#eafcff]",
    assistantBubble: "border border-[#22d3ee]/20 bg-[#08111c] text-[#e9f9ff]",
    suggestion:
      "border border-[#22d3ee]/40 bg-[#091420] text-[#a9e7f6] hover:border-[#22d3ee]/80 hover:bg-[#0d1f2c] hover:text-[#eafcff] focus-visible:ring-[#22d3ee]",
    composer: "border-[#22d3ee]/35 bg-[#071019]",
    input: "text-[#eafcff] placeholder:text-[#7093a5]",
    send:
      "bg-[#22d3ee] text-[#03121a] hover:bg-[#67e8f9] disabled:bg-[#152430] disabled:text-[#587887] focus-visible:ring-[#22d3ee]",
    error: "border-[#f87171]/50 bg-[#2a0d12] text-[#fecaca]",
    notice: "border-[#fbbf24]/40 bg-[#221a08] text-[#fde68a]",
    tool: "border-[#22d3ee]/25 bg-[#08111c]",
    toolTitle: "text-[#a9e7f6]",
    approve:
      "bg-[#22d3ee] text-[#03121a] hover:bg-[#67e8f9] focus-visible:ring-[#22d3ee]",
    deny:
      "border border-[#22d3ee]/30 text-[#9fc6d6] hover:bg-[#0d1b26] hover:text-[#eafcff] focus-visible:ring-[#22d3ee]",
    pre: "bg-[#02040a] text-[#9fc6d6]",
    cornerPrimary: "border-[#22d3ee]",
    cornerSecondary: "border-[#ff2cd4]",
  },
};
