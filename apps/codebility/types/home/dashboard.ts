export type TaskStatusTone = "todo" | "review" | "done";

export interface HomeWelcomeStats {
  projectCount: number;
  applicantsWaiting: number | null;
  tasksDueSoon: number;
}

export interface HomeProjectCard {
  id: string;
  name: string;
  badge: string;
  sprint: string;
  period: string;
  progress: number;
  subtitle: string;
}

export interface HomeTaskItem {
  id: string;
  title: string;
  projectId: string | null;
  projectName: string;
  dueLabel: string;
  statusLabel: string;
  statusTone: TaskStatusTone;
  href: string | null;
}

export interface HomeActivityItem {
  id: string;
  actor: string;
  action: string;
  time: string;
  initials: string;
  avatarColor: string;
}

export interface HomeAnnouncementItem {
  id: string;
  title: string;
  description: string;
  category: string | null;
  updatedAt: string | null;
}
