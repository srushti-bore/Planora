import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { asSchema } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAgentContext } from '@/agent/context';
import { AGENT_TOOL_NAMES, buildTaskTools } from '@/agent/tools';
import { NotFoundError } from '@/lib/errors';
import { confirmationRepository } from '@/repositories/confirmation.repository';
import { taskService } from '@/services/task.service';
import type { TaskDto } from '@/validation/task.schema';

function makeTaskDto(overrides: Partial<TaskDto> = {}): TaskDto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'server-user-1',
    title: 'Buy milk',
    description: null,
    completed: false,
    dueDate: '2026-12-19T11:30:00.000Z',
    priority: 'MEDIUM',
    projectId: null,
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrence: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    ...overrides,
  };
}

const TOOL_CTX = createAgentContext({
  userId: 'server-user-1',
  now: new Date('2026-12-18T10:00:00.000Z'),
  timeZone: 'Asia/Kolkata',
});

const EXEC_OPTIONS = {
  toolCallId: 'tc-test',
  messages: [],
  context: {},
};

describe('Phase 3 Task Tools & Boundaries (FR-AGENT-002/007, FR-TOOL-001–003, FR-SAFE-006)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes exactly the 7 SRS §4.4 tools without userId in any schema', async () => {
    const tools = buildTaskTools(TOOL_CTX);
    expect(Object.keys(tools).sort()).toEqual([...AGENT_TOOL_NAMES].sort());

    for (const toolName of AGENT_TOOL_NAMES) {
      const schema = await asSchema(tools[toolName].inputSchema as Parameters<typeof asSchema>[0])
        .jsonSchema;
      const properties = (schema.properties ?? {}) as Record<string, unknown>;
      const required = Array.isArray(schema.required) ? schema.required : [];
      expect('userId' in properties, `${toolName} schema must not expose userId`).toBe(false);
      expect(required.includes('userId'), `${toolName} schema must not require userId`).toBe(false);
      expect(tools[toolName].description?.length).toBeGreaterThan(20);
    }
  });

  it('never imports repositories or db in any file under src/agent/tools', () => {
    const toolsDir = path.resolve(process.cwd(), 'src/agent/tools');
    const entries = readdirSync(toolsDir).filter((name) => name.endsWith('.ts'));
    expect(entries.length).toBeGreaterThanOrEqual(8);

    for (const file of entries) {
      const content = readFileSync(path.join(toolsDir, file), 'utf8');
      expect(content).not.toMatch(/from\s+['"]@\/(repositories|db)/);
      expect(content).not.toMatch(/from\s+['"]\.\.\/.*(repositories|db)/);
    }
  });

  it('executes createTask, getAllTasks, getTaskById, updateTask, completeTask, and getPendingTasks via TaskService with injected userId', async () => {
    const tools = buildTaskTools(TOOL_CTX);
    const createdDto = makeTaskDto();

    const createSpy = vi.spyOn(taskService, 'create').mockResolvedValueOnce(createdDto);
    const createRes = await tools.createTask.execute!(
      {
        title: 'Buy milk',
        dueDate: '2026-12-19T17:00:00+05:30',
        priority: 'HIGH',
      },
      EXEC_OPTIONS,
    );
    expect(createSpy).toHaveBeenCalledWith(
      'server-user-1',
      expect.objectContaining({ title: 'Buy milk', priority: 'HIGH' }),
      'Asia/Kolkata',
      TOOL_CTX.now,
    );
    expect(createRes).toEqual({ ok: true, data: createdDto });

    const listSpy = vi.spyOn(taskService, 'list').mockResolvedValueOnce([createdDto]);
    const listRes = await tools.getAllTasks.execute!(
      { search: 'milk', status: 'pending', sortBy: 'createdAt', sortOrder: 'desc' },
      EXEC_OPTIONS,
    );
    expect(listSpy).toHaveBeenCalledWith(
      'server-user-1',
      expect.objectContaining({ search: 'milk', status: 'pending' }),
    );
    expect(listRes).toEqual({ ok: true, data: [createdDto] });

    const getSpy = vi.spyOn(taskService, 'getById').mockResolvedValueOnce(createdDto);
    const getRes = await tools.getTaskById.execute!({ id: createdDto.id }, EXEC_OPTIONS);
    expect(getSpy).toHaveBeenCalledWith('server-user-1', createdDto.id);
    expect(getRes).toEqual({ ok: true, data: createdDto });

    const reopenedDto = makeTaskDto({ completed: false, title: 'Buy almond milk' });
    const updateSpy = vi.spyOn(taskService, 'update').mockResolvedValueOnce(reopenedDto);
    const updateRes = await tools.updateTask.execute!(
      { id: createdDto.id, title: 'Buy almond milk', completed: false },
      EXEC_OPTIONS,
    );
    expect(updateSpy).toHaveBeenCalledWith(
      'server-user-1',
      createdDto.id,
      expect.objectContaining({ title: 'Buy almond milk', completed: false }),
      'Asia/Kolkata',
      TOOL_CTX.now,
    );
    expect(updateRes).toEqual({ ok: true, data: reopenedDto });

    const completedPayload = { task: makeTaskDto({ completed: true }), nextOccurrence: null };
    const completeSpy = vi
      .spyOn(taskService, 'completeOccurrence')
      .mockResolvedValueOnce(completedPayload);
    const completeRes = await tools.completeTask.execute!({ id: createdDto.id }, EXEC_OPTIONS);
    expect(completeSpy).toHaveBeenCalledWith('server-user-1', createdDto.id, TOOL_CTX.now);
    expect(completeRes).toEqual({ ok: true, data: completedPayload });

    const pendingSpy = vi.spyOn(taskService, 'getPending').mockResolvedValueOnce([createdDto]);
    const pendingRes = await tools.getPendingTasks.execute!({ limit: 5 }, EXEC_OPTIONS);
    expect(pendingSpy).toHaveBeenCalledWith('server-user-1', 5);
    expect(pendingRes).toEqual({ ok: true, data: [createdDto] });
  });

  it('creates a pending_actions confirmation on deleteTask without calling taskService.delete', async () => {
    const tools = buildTaskTools({
      ...TOOL_CTX,
      conversationId: '33333333-3333-4333-8333-333333333333',
    });
    const dto = makeTaskDto({ title: 'Sensitive task' });
    const getSpy = vi.spyOn(taskService, 'getById').mockResolvedValueOnce(dto);
    const deleteSpy = vi.spyOn(taskService, 'delete');
    const createdAt = TOOL_CTX.now;
    const expiresAt = new Date(createdAt.getTime() + 600_000);
    const createConfSpy = vi.spyOn(confirmationRepository, 'create').mockResolvedValueOnce({
      id: '44444444-4444-4444-8444-444444444444',
      userId: 'server-user-1',
      conversationId: '33333333-3333-4333-8333-333333333333',
      actionType: 'DELETE_TASK',
      payload: {
        taskId: dto.id,
        title: 'Sensitive task',
        recurrenceScope: 'occurrence',
      },
      status: 'PENDING',
      createdAt,
      expiresAt,
      resolvedAt: null,
    });

    const res = await tools.deleteTask.execute!({ id: dto.id }, EXEC_OPTIONS);
    expect(getSpy).toHaveBeenCalledWith('server-user-1', dto.id);
    expect(createConfSpy).toHaveBeenCalledWith({
      userId: 'server-user-1',
      conversationId: '33333333-3333-4333-8333-333333333333',
      actionType: 'DELETE_TASK',
      payload: {
        taskId: dto.id,
        title: 'Sensitive task',
        recurrenceScope: 'occurrence',
      },
      createdAt,
      expiresAt,
    });
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(res).toEqual({
      ok: true,
      data: {
        status: 'confirmation_required',
        confirmationId: '44444444-4444-4444-8444-444444444444',
        action: 'DELETE_TASK',
        taskId: dto.id,
        title: 'Sensitive task',
        recurrenceScope: 'occurrence',
        expiresAt: expiresAt.toISOString(),
        deleted: false,
        message:
          'Confirmation required before deleting "Sensitive task". Task has NOT been deleted yet.',
        summary:
          'Confirmation required before deleting "Sensitive task". Task has NOT been deleted yet.',
      },
    });
  });

  it('returns validation and not-found error envelopes cleanly', async () => {
    const tools = buildTaskTools(TOOL_CTX);

    const invalidCreate = await tools.createTask.execute!(
      { title: '', priority: 'MEDIUM' },
      EXEC_OPTIONS,
    );
    expect(invalidCreate).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });

    const invalidUpdate = await tools.updateTask.execute!(
      { id: '11111111-1111-4111-8111-111111111111' } as never,
      EXEC_OPTIONS,
    );
    expect(invalidUpdate).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });

    vi.spyOn(taskService, 'getById').mockRejectedValueOnce(new NotFoundError('Task not found'));
    const missingDelete = await tools.deleteTask.execute!(
      { id: '11111111-1111-4111-8111-111111111111' },
      EXEC_OPTIONS,
    );
    expect(missingDelete).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Task not found' },
    });
  });
});
