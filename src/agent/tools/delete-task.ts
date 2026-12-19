import { tool } from 'ai';
import { z } from 'zod';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { confirmationService } from '@/services/confirmation.service';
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
  confirmationId: string;
  action: 'DELETE_TASK';
  taskId: string;
  title: string;
  recurrenceScope: RecurrenceScope;
  expiresAt: string;
  deleted: false;
  message: string;
  summary: string;
}

/**
 * Builds the `deleteTask` AI SDK tool.
 * Validates ownership, creates a user-owned, 10-minute expiring `pending_actions` row via ConfirmationService,
 * and returns `confirmation_required` WITHOUT deleting (`FR-SAFE-001`, `FR-SAFE-002`, `FR-TOOL-004`).
 */
export function buildDeleteTaskTool(ctx: AgentContext) {
  return tool({
    description:
      'Request deletion of a task by its UUID `id`. Verifies that the task exists and belongs to the user, creates a pending confirmation expiring in 10 minutes, and returns `confirmation_required` WITHOUT deleting the task. Always inform the user that confirmation is required via the Confirm/Cancel buttons and that the task has NOT been deleted yet.',
    inputSchema: deleteTaskToolSchema,
    execute: (input) =>
      executeToolWithSchema<typeof deleteTaskToolSchema, DeleteTaskConfirmationResult>(
        deleteTaskToolSchema,
        input,
        async (parsed) => {
          const pending = await confirmationService.createDeleteTaskConfirmation(
            ctx.userId,
            parsed.id,
            parsed.scope ?? 'occurrence',
            ctx.conversationId,
            ctx.now,
          );
          const summary = `Confirmation required before deleting "${pending.payload.title}". Task has NOT been deleted yet.`;
          return {
            status: 'confirmation_required',
            confirmationId: pending.id,
            action: 'DELETE_TASK',
            taskId: pending.payload.taskId,
            title: pending.payload.title,
            recurrenceScope: pending.payload.recurrenceScope ?? 'occurrence',
            expiresAt: pending.expiresAt,
            deleted: false,
            message: summary,
            summary,
          };
        },
      ),
  });
}
