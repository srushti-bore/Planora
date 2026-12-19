'use client';

import { getToolName, isToolUIPart, type DynamicToolUIPart, type ToolUIPart } from 'ai';
import { parseToolOutputEnvelope } from '@/validation/chat.schema';
import type {
  CancelActionResponseDto,
  ConfirmActionResponseDto,
  PendingActionDto,
} from '@/validation/confirmation.schema';
import { ConfirmationCard } from './ConfirmationCard';

export type ChatToolPart = ToolUIPart | DynamicToolUIPart;

interface ToolCallCardProps {
  part: ChatToolPart;
  confirmationsById?: ReadonlyMap<string, PendingActionDto>;
  onConfirmAction?: (id: string) => Promise<ConfirmActionResponseDto>;
  onCancelAction?: (id: string) => Promise<CancelActionResponseDto>;
}

const TOOL_LABELS: Record<string, string> = {
  createTask: 'Create task',
  getAllTasks: 'List tasks',
  getTaskById: 'Get task',
  updateTask: 'Update task',
  deleteTask: 'Prepare delete',
  completeTask: 'Complete task',
  getPendingTasks: 'Pending tasks',
};

function formatToolSummary(toolName: string, output: unknown): string | null {
  const parsed = parseToolOutputEnvelope(output);
  if (!parsed) {
    return null;
  }
  if (!parsed.ok) {
    return parsed.errorMessage ?? 'Tool execution failed.';
  }
  const data = parsed.data;
  if (!data) {
    return 'Completed';
  }
  if (parsed.confirmationRequired) {
    if (typeof data.summary === 'string' && data.summary.trim().length > 0) {
      return data.summary;
    }
    const title = typeof data.title === 'string' ? ` "${data.title}"` : '';
    return `Confirmation required before deleting${title}. Task was not deleted.`;
  }

  const singleTask =
    data.task && typeof data.task === 'object' && !Array.isArray(data.task)
      ? (data.task as Record<string, unknown>)
      : null;
  if (singleTask && typeof singleTask.title === 'string') {
    const statusLabel = typeof singleTask.status === 'string' ? ` (${singleTask.status})` : '';
    return `Task: "${singleTask.title}"${statusLabel}`;
  }

  if (typeof data.count === 'number') {
    return `${data.count} ${data.count === 1 ? 'task' : 'tasks'} returned`;
  }

  if (Array.isArray(data.tasks)) {
    const len = data.tasks.length;
    return `${len} ${len === 1 ? 'task' : 'tasks'} returned`;
  }

  if (toolName === 'getAllTasks' || toolName === 'getPendingTasks') {
    return 'Tasks fetched';
  }
  return 'Completed';
}

function safeFormatJson(value: unknown): string {
  if (value === undefined) {
    return 'None';
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function ToolCallCard({
  part,
  confirmationsById,
  onConfirmAction,
  onCancelAction,
}: ToolCallCardProps) {
  if (!isToolUIPart(part)) {
    return null;
  }

  const toolName = getToolName(part);
  const label = TOOL_LABELS[toolName] ?? toolName;
  const isRunning = part.state === 'input-streaming' || part.state === 'input-available';
  const hasStreamError = part.state === 'output-error';
  const parsedOutput =
    part.state === 'output-available' ? parseToolOutputEnvelope(part.output) : null;
  const isConfirmationRequired = Boolean(parsedOutput?.confirmationRequired);
  const persistedConfirmation = parsedOutput?.confirmationId
    ? confirmationsById?.get(parsedOutput.confirmationId)
    : undefined;
  const isFailed = hasStreamError || (parsedOutput !== null && !parsedOutput.ok);

  let badgeLabel = 'Done';
  let badgeClassName =
    'bg-[var(--priority-low-bg)] text-[var(--priority-low-fg)] border-[var(--border-color)]';

  if (isRunning) {
    badgeLabel = 'Running...';
    badgeClassName = 'bg-[var(--org-sky-bg)] text-[var(--org-sky-fg)] border-[var(--border-color)]';
  } else if (isConfirmationRequired) {
    if (persistedConfirmation?.status === 'CONFIRMED') {
      badgeLabel = 'Confirmed';
      badgeClassName =
        'bg-[var(--priority-low-bg)] text-[var(--priority-low-fg)] border-[var(--border-color)]';
    } else if (persistedConfirmation?.status === 'CANCELLED') {
      badgeLabel = 'Cancelled';
      badgeClassName = 'bg-[var(--card-bg)] text-[var(--muted-color)] border-[var(--border-color)]';
    } else if (persistedConfirmation?.status === 'EXPIRED') {
      badgeLabel = 'Expired';
      badgeClassName =
        'bg-[var(--overdue-bg)] text-[var(--overdue-fg)] border-[var(--overdue-border)]';
    } else {
      badgeLabel = 'Confirmation required';
      badgeClassName =
        'bg-[var(--priority-medium-bg)] text-[var(--priority-medium-fg)] border-[var(--border-color)]';
    }
  } else if (isFailed) {
    badgeLabel = 'Failed';
    badgeClassName =
      'bg-[var(--overdue-bg)] text-[var(--overdue-fg)] border-[var(--overdue-border)]';
  }

  const summary = hasStreamError
    ? part.errorText || 'Tool execution failed.'
    : part.state === 'output-available'
      ? formatToolSummary(toolName, part.output)
      : 'Executing validated task tool...';

  return (
    <div
      data-testid={`tool-call-card-${toolName}`}
      data-tool-state={part.state}
      className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-2.5 text-xs text-[var(--text-color)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-semibold text-[var(--text-color)]">{label}</span>
          <code className="truncate rounded bg-[var(--card-bg)] px-1.5 py-0.5 text-[11px] text-[var(--muted-color)]">
            {toolName}
          </code>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[11px] font-medium ${badgeClassName}`}
        >
          {badgeLabel}
        </span>
      </div>

      {summary ? (
        <p className="mt-1.5 break-words text-xs leading-relaxed text-[var(--muted-color)]">
          {summary}
        </p>
      ) : null}

      {isConfirmationRequired &&
      parsedOutput?.confirmationId &&
      onConfirmAction &&
      onCancelAction ? (
        <ConfirmationCard
          confirmationId={parsedOutput.confirmationId}
          taskTitle={parsedOutput.title ?? 'task'}
          recurrenceScope={parsedOutput.recurrenceScope}
          expiresAt={parsedOutput.expiresAt}
          persistedAction={persistedConfirmation}
          onConfirm={onConfirmAction}
          onCancel={onCancelAction}
        />
      ) : null}

      <details className="mt-2">
        <summary className="cursor-pointer select-none text-[11px] font-medium text-[var(--muted-color)] hover:text-[var(--text-color)]">
          Details
        </summary>
        <div className="mt-1.5 space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-bg)] p-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-color)]">
              Arguments
            </p>
            <pre className="mt-0.5 max-h-32 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-[var(--text-color)]">
              {safeFormatJson(part.input)}
            </pre>
          </div>
          {part.state === 'output-available' ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                Result
              </p>
              <pre className="mt-0.5 max-h-36 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-[var(--text-color)]">
                {safeFormatJson(part.output)}
              </pre>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}
