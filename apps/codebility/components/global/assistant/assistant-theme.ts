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
      "border-white/15 bg-[#0b0813]/90 text-[#f6f2ff] shadow-[0_18px_50px_-12px_rgba(151,71,255,0.55)] hover:scale-[1.04] hover:border-[#a78bfa]/50 focus-visible:ring-[#a78bfa] focus-visible:ring-offset-[#030303]",
    launcherHud:
      "border-white/10 bg-[#0b0813]/90 text-[#e9e2ff] shadow-[0_12px_36px_-12px_rgba(0,0,0,0.9)]",
    closeBadge: "border-[#a78bfa]/50 bg-[#0b0813] text-[#e9e2ff]",
    panel:
      "border-white/10 bg-[#0b0813]/95 text-[#f6f2ff] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.9),0_0_60px_-28px_rgba(151,71,255,0.55)] backdrop-blur-2xl",
    header: "border-white/[0.06] bg-transparent",
    portrait: "border-white/10 bg-white/[0.04]",
    title: "text-[#f6f2ff]",
    muted: "text-white/55",
    status: "text-[#c4b5fd]",
    close:
      "text-white/50 hover:bg-white/[0.06] hover:text-white focus-visible:ring-[#a78bfa]",
    userBubble:
      "bg-[linear-gradient(135deg,#9747ff_0%,#c026d3_55%,#e879f9_100%)] text-white shadow-[0_10px_30px_-14px_rgba(151,71,255,0.8)]",
    assistantBubble:
      "border border-white/[0.07] bg-white/[0.035] text-white/85",
    suggestion:
      "border-white/10 bg-white/[0.04] text-white/65 hover:border-[#a78bfa]/50 hover:bg-white/[0.07] hover:text-white focus-visible:ring-[#a78bfa]",
    composer: "border-white/10 bg-white/[0.04] focus-within:border-[#a78bfa]/50",
    input: "text-white placeholder:text-white/35",
    send:
      "bg-[linear-gradient(135deg,#9747ff_0%,#d946ef_100%)] text-white hover:opacity-90 disabled:bg-white/[0.06] disabled:text-white/25 focus-visible:ring-[#a78bfa]",
    error: "border-red-400/25 bg-red-500/10 text-red-200",
    notice: "border-amber-400/25 bg-amber-400/10 text-amber-100",
    tool: "border border-white/[0.08] bg-white/[0.03]",
    toolTitle: "text-white/80",
    approve:
      "bg-[linear-gradient(135deg,#9747ff_0%,#d946ef_100%)] text-white hover:opacity-90 focus-visible:ring-[#a78bfa]",
    deny:
      "border border-white/15 text-white/60 hover:bg-white/[0.06] hover:text-white focus-visible:ring-[#a78bfa]",
    pre: "bg-black/40 text-white/55",
    cornerPrimary: "",
    cornerSecondary: "",
  },
  member: {
    launcher:
      "border-white/15 bg-[#051015]/90 text-[#ecfdff] shadow-[0_18px_50px_-12px_rgba(34,211,238,0.5)] hover:scale-[1.04] hover:border-[#22d3ee]/50 focus-visible:ring-[#22d3ee] focus-visible:ring-offset-[#030303]",
    launcherHud:
      "border-white/10 bg-[#051015]/90 text-[#d9f9ff] shadow-[0_12px_36px_-12px_rgba(0,0,0,0.9)]",
    closeBadge: "border-[#22d3ee]/50 bg-[#051015] text-[#d9f9ff]",
    panel:
      "border-white/10 bg-[#051015]/95 text-[#ecfdff] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.9),0_0_60px_-28px_rgba(34,211,238,0.45)] backdrop-blur-2xl",
    header: "border-white/[0.06] bg-transparent",
    portrait: "border-white/10 bg-white/[0.04]",
    title: "text-[#ecfdff]",
    muted: "text-white/55",
    status: "text-[#67e8f9]",
    close:
      "text-white/50 hover:bg-white/[0.06] hover:text-white focus-visible:ring-[#22d3ee]",
    userBubble:
      "bg-[linear-gradient(135deg,#0891b2_0%,#22d3ee_100%)] text-[#031215] shadow-[0_10px_30px_-14px_rgba(34,211,238,0.7)]",
    assistantBubble:
      "border border-white/[0.07] bg-white/[0.035] text-white/85",
    suggestion:
      "border-white/10 bg-white/[0.04] text-white/65 hover:border-[#22d3ee]/50 hover:bg-white/[0.07] hover:text-white focus-visible:ring-[#22d3ee]",
    composer: "border-white/10 bg-white/[0.04] focus-within:border-[#22d3ee]/50",
    input: "text-white placeholder:text-white/35",
    send:
      "bg-[linear-gradient(135deg,#0891b2_0%,#22d3ee_100%)] text-[#031215] hover:opacity-90 disabled:bg-white/[0.06] disabled:text-white/25 focus-visible:ring-[#22d3ee]",
    error: "border-red-400/25 bg-red-500/10 text-red-200",
    notice: "border-amber-400/25 bg-amber-400/10 text-amber-100",
    tool: "border border-white/[0.08] bg-white/[0.03]",
    toolTitle: "text-white/80",
    approve:
      "bg-[linear-gradient(135deg,#0891b2_0%,#22d3ee_100%)] text-[#031215] hover:opacity-90 focus-visible:ring-[#22d3ee]",
    deny:
      "border border-white/15 text-white/60 hover:bg-white/[0.06] hover:text-white focus-visible:ring-[#22d3ee]",
    pre: "bg-black/40 text-white/55",
    cornerPrimary: "",
    cornerSecondary: "",
  },
};
