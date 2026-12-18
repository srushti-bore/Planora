import { tool } from 'ai';
import { z } from 'zod';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';
import { recurrenceScopeSchema, type RecurrenceScope } from '@/validation/recurrence.schema';
import { taskIdSchema } from '@/validation/task.schema';

const deleteTaskToolSchema = z
  .object({
    id: taskIdSchema.describe('UUID of the task requested for deletion.'),
    scope: recurrenceScopeSchema
      .optional()
      .describe("Optional recurrence scope: 'occurrence' (default) or 'series'."),
  })
  .strict();

export interface DeleteTaskConfirmationResult {
  status: 'confirmation_required';
  action: 'DELETE_TASK';
  taskId: string;
  title: string;
  recurrenceScope: RecurrenceScope;
  deleted: false;
  message: string;
}

/**
 * Builds the `deleteTask` AI SDK tool.
 * In Phase 3, verifies task ownership via TaskService and returns `confirmation_required` WITHOUT deleting (`PHASES.md` Phase 3; full confirmation flow in Phase 6).
 */
export function buildDeleteTaskTool(ctx: AgentContext) {
  return tool({
    description:
      'Request deletion of a task by its UUID `id`. Verifies that the task exists and belongs to the user, then returns `confirmation_required` WITHOUT deleting the task (explicit UI confirmation workflow is implemented in Phase 6). Always tell the user that confirmation is required and the task has NOT been deleted.',
    inputSchema: deleteTaskToolSchema,
    execute: (input) =>
      executeToolWithSchema<typeof deleteTaskToolSchema, DeleteTaskConfirmationResult>(
        deleteTaskToolSchema,
        input,
        async (parsed) => {
          const task = await taskService.getById(ctx.userId, parsed.id);
          return {
            status: 'confirmation_required',
            action: 'DELETE_TASK',
            taskId: task.id,
            title: task.title,
            recurrenceScope: parsed.scope ?? 'occurrence',
            deleted: false,
            message: `Confirmation required before deleting "${task.title}". No task was deleted.`,
          };
        },
      ),
  });
}
