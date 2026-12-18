import type {
  CreateProjectFormInput,
  DeleteProjectQuery,
  ProjectDto,
  UpdateProjectInput,
} from '@/validation/project.schema';
import type {
  RecurrenceRuleDto,
  RecurrenceScope,
  UpdateRecurrenceRuleInput,
} from '@/validation/recurrence.schema';
import type {
  CreateSubtaskFormInput,
  SubtaskDto,
  UpdateSubtaskInput,
} from '@/validation/subtask.schema';
import type { CreateTagFormInput, TagDto, UpdateTagInput } from '@/validation/tag.schema';
import type {
  BulkCompleteTasksResponseDto,
  BulkRestoreTasksResponseDto,
  BulkTrashTasksResponseDto,
  CompleteTaskResponseDto,
  CreateTaskFormInput,
  ListTasksQuery,
  SkipTaskResponseDto,
  TaskDto,
  TodayTasksResponseDto,
  TrashedTaskDto,
  UpcomingTasksResponseDto,
  UpdateTaskInput,
} from '@/validation/task.schema';

export const TRASH_URL = '/api/trash';
export const TODAY_URL = '/api/tasks/today';
export const PROJECTS_ALL_URL = '/api/projects?status=all';
export const TAGS_URL = '/api/tags';

export function buildSubtasksUrl(taskId: string): string {
  return `/api/tasks/${taskId}/subtasks`;
}

export function buildUpcomingUrl(query?: {
  includeCompleted?: boolean;
  projectId?: string;
  tagId?: string;
}): string {
  const params = new URLSearchParams();
  if (query?.includeCompleted) {
    params.set('includeCompleted', 'true');
  }
  if (query?.projectId) {
    params.set('projectId', query.projectId);
  }
  if (query?.tagId) {
    params.set('tagId', query.tagId);
  }
  const qs = params.toString();
  return qs ? `/api/tasks/upcoming?${qs}` : '/api/tasks/upcoming';
}

export class TaskClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, string[] | undefined>;

  constructor(
    message: string,
    code: string,
    status: number,
    details?: Record<string, string[] | undefined>,
  ) {
    super(message);
    this.name = 'TaskClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ApiErrorShape {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string[] | undefined>;
  };
}

async function parseErrorResponse(response: Response): Promise<TaskClientError> {
  try {
    const body = (await response.json()) as ApiErrorShape;
    const code = body.error?.code ?? 'INTERNAL';
    const message = body.error?.message ?? 'Something went wrong. Please try again.';
    return new TaskClientError(message, code, response.status, body.error?.details);
  } catch {
    return new TaskClientError(
      'Unable to reach the server. Please try again.',
      'INTERNAL',
      response.status,
    );
  }
}

export function buildTasksUrl(query?: Partial<ListTasksQuery>): string {
  const params = new URLSearchParams();
  if (query?.status && query.status !== 'all') {
    params.set('status', query.status);
  }
  if (query?.priority) {
    params.set('priority', query.priority);
  }
  if (query?.projectId) {
    params.set('projectId', query.projectId);
  }
  if (query?.tagId) {
    params.set('tagId', query.tagId);
  }
  if (query?.dueBefore) {
    params.set('dueBefore', query.dueBefore);
  }
  if (query?.dueAfter) {
    params.set('dueAfter', query.dueAfter);
  }
  if (query?.calendar) {
    params.set('calendar', query.calendar);
  }
  if (query?.search && query.search.trim().length > 0) {
    params.set('search', query.search.trim());
  }
  if (query?.sortBy) {
    params.set('sortBy', query.sortBy);
  }
  if (query?.sortOrder) {
    params.set('sortOrder', query.sortOrder);
  }
  if (query?.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const qs = params.toString();
  return qs ? `/api/tasks?${qs}` : '/api/tasks';
}

export function buildCalendarTasksUrl(query: {
  dueAfter: string;
  dueBefore: string;
  projectId?: string;
  tagId?: string;
  status?: ListTasksQuery['status'];
  priority?: ListTasksQuery['priority'];
}): string {
  return buildTasksUrl({
    dueAfter: query.dueAfter,
    dueBefore: query.dueBefore,
    calendar: 'true',
    projectId: query.projectId || undefined,
    tagId: query.tagId || undefined,
    status: query.status,
    priority: query.priority || undefined,
    sortBy: 'dueDate',
    sortOrder: 'asc',
  });
}

export async function fetchTasks(url: string): Promise<TaskDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tasks: TaskDto[] };
  return data.tasks;
}

export async function fetchTodayTasks(url: string = TODAY_URL): Promise<TodayTasksResponseDto> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as TodayTasksResponseDto;
}

export async function fetchUpcomingTasks(url: string): Promise<UpcomingTasksResponseDto> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as UpcomingTasksResponseDto;
}

export async function createTaskRequest(input: CreateTaskFormInput): Promise<TaskDto> {
  const response = await fetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function updateTaskRequest(id: string, input: UpdateTaskInput): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function completeTaskRequest(id: string): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${id}/complete`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as CompleteTaskResponseDto;
  return data.task;
}

export async function skipTaskRequest(id: string): Promise<SkipTaskResponseDto> {
  const response = await fetch(`/api/tasks/${id}/skip`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as SkipTaskResponseDto;
}

export async function deleteTaskRequest(
  id: string,
  scope: RecurrenceScope = 'occurrence',
): Promise<void> {
  const url = scope === 'series' ? `/api/tasks/${id}?scope=series` : `/api/tasks/${id}`;
  const response = await fetch(url, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export async function fetchTrash(url: string = TRASH_URL): Promise<TrashedTaskDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tasks: TrashedTaskDto[] };
  return data.tasks;
}

export async function restoreTaskRequest(id: string): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${id}/restore`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function permanentDeleteTaskRequest(id: string): Promise<void> {
  const response = await fetch(`/api/trash/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export async function bulkCompleteTasksRequest(
  taskIds: string[],
): Promise<BulkCompleteTasksResponseDto> {
  const response = await fetch('/api/tasks/bulk-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ taskIds }),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as BulkCompleteTasksResponseDto;
}

export async function bulkTrashTasksRequest(
  taskIds: string[],
  recurrenceScope?: RecurrenceScope,
): Promise<BulkTrashTasksResponseDto> {
  const payload = recurrenceScope ? { taskIds, recurrenceScope } : { taskIds };
  const response = await fetch('/api/tasks/bulk-trash', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as BulkTrashTasksResponseDto;
}

export async function bulkRestoreTasksRequest(
  taskIds: string[],
  options?: { reactivateRuleIds?: string[]; revertSpawnedTaskIds?: string[] },
): Promise<BulkRestoreTasksResponseDto> {
  const payload: {
    taskIds: string[];
    reactivateRuleIds?: string[];
    revertSpawnedTaskIds?: string[];
  } = { taskIds };
  if (options?.reactivateRuleIds && options.reactivateRuleIds.length > 0) {
    payload.reactivateRuleIds = options.reactivateRuleIds;
  }
  if (options?.revertSpawnedTaskIds && options.revertSpawnedTaskIds.length > 0) {
    payload.revertSpawnedTaskIds = options.revertSpawnedTaskIds;
  }
  const response = await fetch('/api/tasks/bulk-restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as BulkRestoreTasksResponseDto;
}

export async function fetchRecurrences(): Promise<RecurrenceRuleDto[]> {
  const response = await fetch('/api/recurrences', { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { recurrences: RecurrenceRuleDto[] };
  return data.recurrences;
}

export async function updateRecurrenceRequest(
  id: string,
  input: UpdateRecurrenceRuleInput,
): Promise<RecurrenceRuleDto> {
  const response = await fetch(`/api/recurrences/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { recurrence: RecurrenceRuleDto };
  return data.recurrence;
}

export async function stopRecurrenceRequest(id: string): Promise<void> {
  const response = await fetch(`/api/recurrences/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export async function addTaskTagsRequest(id: string, tagIds: string[]): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${id}/tags`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tagIds }),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function removeTaskTagRequest(id: string, tagId: string): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${id}/tags/${tagId}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function fetchProjects(url: string = PROJECTS_ALL_URL): Promise<ProjectDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { projects: ProjectDto[] };
  return data.projects;
}

export async function createProjectRequest(input: CreateProjectFormInput): Promise<ProjectDto> {
  const response = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { project: ProjectDto };
  return data.project;
}

export async function updateProjectRequest(
  id: string,
  input: UpdateProjectInput,
): Promise<ProjectDto> {
  const response = await fetch(`/api/projects/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { project: ProjectDto };
  return data.project;
}

export async function deleteProjectRequest(
  id: string,
  query?: Partial<DeleteProjectQuery>,
): Promise<void> {
  const params = new URLSearchParams();
  if (query?.mode) {
    params.set('mode', query.mode);
  }
  if (query?.targetProjectId) {
    params.set('targetProjectId', query.targetProjectId);
  }
  const qs = params.toString();
  const response = await fetch(qs ? `/api/projects/${id}?${qs}` : `/api/projects/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export async function fetchTags(url: string = TAGS_URL): Promise<TagDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tags: TagDto[] };
  return data.tags;
}

export async function createTagRequest(input: CreateTagFormInput): Promise<TagDto> {
  const response = await fetch('/api/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tag: TagDto };
  return data.tag;
}

export async function updateTagRequest(id: string, input: UpdateTagInput): Promise<TagDto> {
  const response = await fetch(`/api/tags/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tag: TagDto };
  return data.tag;
}

export async function deleteTagRequest(id: string): Promise<void> {
  const response = await fetch(`/api/tags/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export interface SubtasksResponse {
  task: TaskDto;
  subtasks: SubtaskDto[];
}

export async function fetchSubtasks(url: string): Promise<SubtasksResponse> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as SubtasksResponse;
}

export async function createSubtaskRequest(
  taskId: string,
  input: CreateSubtaskFormInput,
): Promise<{ subtask: SubtaskDto; task: TaskDto }> {
  const response = await fetch(buildSubtasksUrl(taskId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as { subtask: SubtaskDto; task: TaskDto };
}

export async function updateSubtaskRequest(
  taskId: string,
  subtaskId: string,
  input: UpdateSubtaskInput,
): Promise<{ subtask: SubtaskDto; task: TaskDto }> {
  const response = await fetch(`/api/tasks/${taskId}/subtasks/${subtaskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as { subtask: SubtaskDto; task: TaskDto };
}

export async function deleteSubtaskRequest(taskId: string, subtaskId: string): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${taskId}/subtasks/${subtaskId}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}
