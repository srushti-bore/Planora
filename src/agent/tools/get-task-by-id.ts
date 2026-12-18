import { tool } from 'ai';
import { z } from 'zod';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';
import { taskIdSchema } from '@/validation/task.schema';

const getTaskByIdSchema = z
  .object({
    id: taskIdSchema.describe('UUID of the task to retrieve.'),
  })
  .strict();

/**
 * Builds the `getTaskById` AI SDK tool bound to the server-provided AgentContext.
 */
export function buildGetTaskByIdTool(ctx: AgentContext) {
  return tool({
    description:
      'Retrieve full details for a single task by its UUID `id`. Returns NOT_FOUND if the task does not exist or does not belong to the user.',
    inputSchema: getTaskByIdSchema,
    execute: (input) =>
      executeToolWithSchema(getTaskByIdSchema, input, (parsed) =>
        taskService.getById(ctx.userId, parsed.id),
      ),
  });
}
