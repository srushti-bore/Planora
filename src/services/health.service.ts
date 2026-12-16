import { healthRepository } from '@/repositories/health.repository';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  app: 'ok';
  database: 'connected' | 'disconnected';
  timestamp: string;
}

export const healthService = {
  async getHealth(): Promise<HealthStatus> {
    const dbConnected = await healthRepository.ping();
    return {
      status: dbConnected ? 'ok' : 'degraded',
      app: 'ok',
      database: dbConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    };
  },
};
