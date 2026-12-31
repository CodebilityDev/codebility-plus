export type TaskVariant = "regular" | "developer";

export type TaskCardColor =
  | "default"
  | "blue"
  | "violet"
  | "teal"
  | "amber"
  | "rose";

export type KanbanColumnColor = TaskCardColor;

export interface KanbanTaskAssignee {
  id: string;
  firstName: string;
  lastName: string;
  imageUrl: string | null;
  displayPosition: string | null;
}

export interface KanbanChecklistItem {
  id: string;
  taskId: string;
  label: string;
  done: boolean;
  commitHash: string | null;
  position: number;
}

export interface KanbanAttachmentItem {
  id: string;
  taskId: string | null;
  fileName: string;
  url: string;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
}

export interface NewTaskChecklistInput {
  label: string;
  done?: boolean;
  commitHash?: string | null;
}

export interface ProjectListItem {
  id: string;
  name: string;
  status: string | null;
  projectCode: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface SprintListItem {
  id: string;
  name: string | null;
  startAt: string;
  endAt: string;
  hasBoard: boolean;
}

export interface SprintSummary {
  sprints: number;
  ready: number;
  cards: number;
  points: number;
}

export interface KanbanProjectStats {
  total: number;
  in_progress: number;
  pending: number;
  completed: number;
}

export interface KanbanListPage<T> {
  items: T[];
  nextOffset: number | null;
}

export interface KanbanTask {
  id: string;
  title: string;
  description: string | null;
  columnId: string;
  position: number;
  priority: string | null;
  codevId: string | null;
  dueDate: string | null;
  updatedAt: string | null;
  version: number;
  difficulty: string | null;
  points: number | null;
  type: string | null;
  skillCategoryId: string | null;
  deadline: string | null;
  sidekickIds: string[];
  prLink: string | null;
  taskVariant: TaskVariant;
  cardColor?: TaskCardColor;
  labels: string[];
  ticketCode: string | null;
  checklistTotal?: number;
  checklistDone?: number;
  assignee: KanbanTaskAssignee | null;
}

export interface KanbanTaskTotals {
  cards: number;
  points: number;
}

export interface KanbanTaskCursor {
  position: number;
  id: string;
}

export interface KanbanColumnPage {
  tasks: KanbanTask[];
  nextCursor: KanbanTaskCursor | null;
  totals: KanbanTaskTotals;
}

export interface KanbanColumn {
  id: string;
  name: string;
  position: number;
  updatedAt: string | null;
  color?: KanbanColumnColor;
}

export interface KanbanBoardSnapshot {
  boardId: string;
  boardName: string;
  projectId: string;
  projectName: string;
  sprintId: string;
  sprintName: string | null;
  sprintStartAt?: string | null;
  sprintEndAt?: string | null;
  columns: KanbanColumn[];
  tasks: KanbanTask[];
  taskTotalsByColumn?: Record<string, KanbanTaskTotals>;
  nextTaskCursorByColumn?: Record<string, KanbanTaskCursor | null>;
}

export interface KanbanSprintsPageProps {
  params: Promise<{ projectId: string }>;
}

export interface KanbanBoardPageProps {
  params: Promise<{ projectId: string; sprintId: string }>;
}

export interface AssigneeOption {
  id: string;
  firstName: string;
  lastName: string;
  imageUrl: string | null;
  displayPosition: string | null;
}

export interface SkillCategoryOption {
  id: string;
  name: string;
}

export interface TaskPanelData {
  task: KanbanTask | null;
  checklist: KanbanChecklistItem[];
  attachments: KanbanAttachmentItem[];
  assignees: AssigneeOption[];
  skillCategories: SkillCategoryOption[];
}

export interface KanbanTaskFilters {
  search: string;
  assigneeId: string | null;
  priority: string | null;
  difficulty: string | null;
  type: string | null;
  skillCategoryId: string | null;
}

export type KanbanFilterField = Exclude<keyof KanbanTaskFilters, "search">;

export interface KanbanFilterOptions {
  assignees: AssigneeOption[];
  skillCategories: SkillCategoryOption[];
}

export type KanbanConnection = "connecting" | "live" | "offline";

export interface KanbanBoardState {
  boardId: string;
  boardName: string;
  projectId: string;
  projectName: string;
  sprintId: string;
  sprintName: string | null;
  columnsById: Record<string, KanbanColumn>;
  columnOrder: string[];
  tasksById: Record<string, KanbanTask>;
  taskIdsByColumn: Record<string, string[]>;
  taskTotalsByColumn: Record<string, KanbanTaskTotals>;
  nextTaskCursorByColumn: Record<string, KanbanTaskCursor | null>;
}

export interface KanbanState extends KanbanBoardState {
  pending: Record<string, boolean>;
  connection: KanbanConnection;
  syncing: boolean;
  filters: KanbanTaskFilters;
  filtering: boolean;
}
