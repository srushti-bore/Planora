import { NextResponse } from 'next/server';
import { handleRoute } from '@/lib/http';
import { healthService } from '@/services/health.service';

export const GET = handleRoute(async () => {
  const health = await healthService.getHealth();
  const status = health.database === 'connected' ? 200 : 503;
  return NextResponse.json(health, { status });
});
