import type { AgentContext } from '@/agent/context';
import { buildCompleteTaskTool } from '@/agent/tools/complete-task';
import { buildCreateTaskTool } from '@/agent/tools/create-task';
import { buildDeleteTaskTool } from '@/agent/tools/delete-task';
import { buildGetAllTasksTool } from '@/agent/tools/get-all-tasks';
import { buildGetPendingTasksTool } from '@/agent/tools/get-pending-tasks';
import { buildGetTaskByIdTool } from '@/agent/tools/get-task-by-id';
import { buildUpdateTaskTool } from '@/agent/tools/update-task';

import { MUTATING_TASK_TOOL_NAMES } from '@/validation/chat.schema';

export const AGENT_TOOL_NAMES = [
  'createTask',
  'getAllTasks',
  'getTaskById',
  'updateTask',
  'deleteTask',
  'completeTask',
  'getPendingTasks',
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export const MUTATING_AGENT_TOOL_NAMES: ReadonlySet<string> = MUTATING_TASK_TOOL_NAMES;

/**
 * Builds the seven validated SRS §4.4 task tools bound to the server-resolved AgentContext.
 * `userId` is captured in closure only and never exposed in any tool schema.
 */
export function buildTaskTools(ctx: AgentContext) {
  return {
    createTask: buildCreateTaskTool(ctx),
    getAllTasks: buildGetAllTasksTool(ctx),
    getTaskById: buildGetTaskByIdTool(ctx),
    updateTask: buildUpdateTaskTool(ctx),
    deleteTask: buildDeleteTaskTool(ctx),
    completeTask: buildCompleteTaskTool(ctx),
    getPendingTasks: buildGetPendingTasksTool(ctx),
  };
}

export type TaskToolSet = ReturnType<typeof buildTaskTools>;
