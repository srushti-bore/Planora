import { AuthScreen } from '@/components/auth/AuthScreen';
import { PlanoraWorkspace } from '@/components/tasks/PlanoraWorkspace';
import { requireCurrentUser } from '@/lib/current-user';
import { getTimePeriod, isValidTimePeriod, nowUtc } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import type { AuthUserDto } from '@/validation/auth.schema';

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

  let currentUser: AuthUserDto | null = null;
  try {
    currentUser = await requireCurrentUser();
  } catch {
    currentUser = null;
  }

  if (!currentUser) {
    return (
      <AuthScreen
        initialPeriod={initialPeriod}
        timeZone={APP_TIMEZONE}
        previewPeriod={previewPeriod}
      />
    );
  }

  return (
    <PlanoraWorkspace
      initialPeriod={initialPeriod}
      timeZone={APP_TIMEZONE}
      previewPeriod={previewPeriod}
      currentUser={currentUser}
    />
  );
}
