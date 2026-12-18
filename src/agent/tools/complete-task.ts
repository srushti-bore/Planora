import { tool } from 'ai';
import { z } from 'zod';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';
import { taskIdSchema } from '@/validation/task.schema';

const completeTaskToolSchema = z
  .object({
    id: taskIdSchema.describe('UUID of the task to mark complete.'),
  })
  .strict();

/**
 * Builds the `completeTask` AI SDK tool bound to the server-provided AgentContext.
 */
export function buildCompleteTaskTool(ctx: AgentContext) {
  return tool({
    description:
      'Mark a task as completed by its UUID `id` (idempotent). For recurring tasks, this completes the current occurrence and spawns `nextOccurrence` automatically when eligible.',
    inputSchema: completeTaskToolSchema,
    execute: (input) =>
      executeToolWithSchema(completeTaskToolSchema, input, (parsed) =>
        taskService.completeOccurrence(ctx.userId, parsed.id, ctx.now),
      ),
  });
}
