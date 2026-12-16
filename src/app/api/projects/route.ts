import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { projectService } from '@/services/project.service';
import { createProjectSchema, listProjectsQuerySchema } from '@/validation/project.schema';

export const GET = handleRoute(async (request) => {
  const userId = getCurrentUserId();
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = listProjectsQuerySchema.parse(rawParams);
  const projects = await projectService.list(userId, query);
  return NextResponse.json({ projects }, { status: 200 });
});

export const POST = handleRoute(async (request) => {
  const userId = getCurrentUserId();
  const body = await parseJsonBody(request);
  const input = createProjectSchema.parse(body);
  const project = await projectService.create(userId, input);
  return NextResponse.json({ project }, { status: 201 });
});
