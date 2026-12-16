import { PlanoraWorkspace } from '@/components/tasks/PlanoraWorkspace';
import { getTimePeriod, isValidTimePeriod, nowUtc } from '@/lib/dates';
import { getEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<{ previewPeriod?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const { APP_TIMEZONE } = getEnv();
  const initialPeriod = getTimePeriod(nowUtc(), APP_TIMEZONE);
  const params = await searchParams;

  const previewPeriod =
    process.env.NODE_ENV !== 'production' && isValidTimePeriod(params.previewPeriod)
      ? params.previewPeriod
      : undefined;

  return (
    <PlanoraWorkspace
      initialPeriod={initialPeriod}
      timeZone={APP_TIMEZONE}
      previewPeriod={previewPeriod}
    />
  );
}
