import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { projectService } from '@/services/project.service';
import {
  deleteProjectQuerySchema,
  projectIdSchema,
  updateProjectSchema,
} from '@/validation/project.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = projectIdSchema.parse(rawId);
  const project = await projectService.getById(await requireCurrentUserId(), id);
  return NextResponse.json({ project }, { status: 200 });
});

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = projectIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = updateProjectSchema.parse(body);
  const project = await projectService.update(await requireCurrentUserId(), id, input);
  return NextResponse.json({ project }, { status: 200 });
});

export const DELETE = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = projectIdSchema.parse(rawId);
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = deleteProjectQuerySchema.parse(rawParams);
  await projectService.delete(await requireCurrentUserId(), id, query);
  return new NextResponse(null, { status: 204 });
});
