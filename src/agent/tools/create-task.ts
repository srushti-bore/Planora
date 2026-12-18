import { tool } from 'ai';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';
import { createTaskSchema } from '@/validation/task.schema';

/**
 * Builds the `createTask` AI SDK tool bound to the server-provided AgentContext.
 */
export function buildCreateTaskTool(ctx: AgentContext) {
  return tool({
    description:
      "Create a new task for the current user. Use this when the user asks to add, create, schedule, or remind them of a task. Convert relative dates/times ('tomorrow 5pm', 'kal shaam 6 baje', 'next Friday') using the system prompt's current date, time, and timezone into an ISO 8601 string with timezone offset (e.g. '2026-12-19T17:00:00+05:30'). Supports title (required, 1-200 chars), optional description, optional dueDate, priority (LOW | MEDIUM | HIGH, defaults to MEDIUM), optional projectId, optional tagIds, and optional recurrence (which requires dueDate).",
    inputSchema: createTaskSchema,
    execute: (input) =>
      executeToolWithSchema(createTaskSchema, input, (parsed) =>
        taskService.create(ctx.userId, parsed, ctx.timeZone, ctx.now),
      ),
  });
}
