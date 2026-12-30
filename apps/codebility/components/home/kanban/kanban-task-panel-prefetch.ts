import { getTaskPanelData } from "@/actions/home/kanban/task-panel";
import {
  clearTaskPanelRequest,
  getCachedTaskPanel,
  getTaskPanelRequest,
  setCachedTaskPanel,
  setTaskPanelRequest,
} from "@/utils/home/kanban/task-panel-cache";

export function prefetchTaskPanelData(
  taskId: string,
  updatedAt: string | null,
): void {
  if (getCachedTaskPanel(taskId, updatedAt)) return;
  if (getTaskPanelRequest(taskId)) return;

  const request = getTaskPanelData(taskId).then((data) => {
    if (data) setCachedTaskPanel(taskId, data);
    return data;
  });

  setTaskPanelRequest(taskId, request);
  void request
    .catch(() => undefined)
    .finally(() => clearTaskPanelRequest(taskId, request));
}
