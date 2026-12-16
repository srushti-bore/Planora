import type {
  CreateTaskFormInput,
  ListTasksQuery,
  TaskDto,
  TrashedTaskDto,
  UpdateTaskInput,
} from '@/validation/task.schema';

export const TRASH_URL = '/api/trash';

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
  if (query?.dueBefore) {
    params.set('dueBefore', query.dueBefore);
  }
  if (query?.dueAfter) {
    params.set('dueAfter', query.dueAfter);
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

export async function fetchTasks(url: string): Promise<TaskDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tasks: TaskDto[] };
  return data.tasks;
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
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function deleteTaskRequest(id: string): Promise<void> {
  const response = await fetch(`/api/tasks/${id}`, {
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
