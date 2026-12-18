import { tool } from 'ai';
import { z } from 'zod';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';

const getPendingTasksToolSchema = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20)
      .describe('Maximum number of pending tasks to return (1-100, default 20).'),
  })
  .strict();

/**
 * Builds the `getPendingTasks` AI SDK tool bound to the server-provided AgentContext.
 */
export function buildGetPendingTasksTool(ctx: AgentContext) {
  return tool({
    description:
      'List pending (incomplete) tasks ordered by dueDate ascending (soonest and overdue tasks first). Use this when the user asks what tasks are pending, due soon, or overdue.',
    inputSchema: getPendingTasksToolSchema,
    execute: (input) =>
      executeToolWithSchema(getPendingTasksToolSchema, input, (parsed) =>
        taskService.getPending(ctx.userId, parsed.limit),
      ),
  });
}
