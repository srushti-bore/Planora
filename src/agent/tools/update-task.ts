import { tool } from 'ai';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';
import { updateTaskToolSchema } from '@/validation/task.schema';

/**
 * Builds the `updateTask` AI SDK tool bound to the server-provided AgentContext.
 */
export function buildUpdateTaskTool(ctx: AgentContext) {
  return tool({
    description:
      'Partially update an existing task by its UUID `id`. Provide only fields to change: title, description (or null to clear), dueDate (ISO 8601 datetime with timezone offset, or null to clear), priority (LOW | MEDIUM | HIGH), completed (true/false; use completed=false to reopen a completed task), projectId, tagIds, editScope (occurrence | series), or recurrence. First locate the task UUID via getAllTasks or getPendingTasks when needed.',
    inputSchema: updateTaskToolSchema,
    execute: (input) =>
      executeToolWithSchema(updateTaskToolSchema, input, ({ id, ...patch }) =>
        taskService.update(ctx.userId, id, patch, ctx.timeZone, ctx.now),
      ),
  });
}
