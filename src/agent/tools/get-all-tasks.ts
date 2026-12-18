import { tool } from 'ai';
import type { AgentContext } from '@/agent/context';
import { executeToolWithSchema } from '@/agent/result';
import { taskService } from '@/services/task.service';
import { listTasksQuerySchema } from '@/validation/task.schema';

/**
 * Builds the `getAllTasks` AI SDK tool bound to the server-provided AgentContext.
 */
export function buildGetAllTasksTool(ctx: AgentContext) {
  return tool({
    description:
      "List or search the user's active tasks using optional filters. Use this to find tasks by title/description keyword (`search`), status ('all' | 'pending' | 'completed'), priority ('LOW' | 'MEDIUM' | 'HIGH'), dueBefore / dueAfter ISO 8601 datetimes with offset, projectId (UUID or 'unassigned'), tagId, sortBy ('dueDate' | 'priority' | 'createdAt'), sortOrder ('asc' | 'desc'), and limit (1-1000). Always search here first to resolve a natural-language task name to its UUID before calling updateTask, completeTask, or deleteTask.",
    inputSchema: listTasksQuerySchema,
    execute: (input) =>
      executeToolWithSchema(listTasksQuerySchema, input, (parsed) =>
        taskService.list(ctx.userId, parsed),
      ),
  });
}
