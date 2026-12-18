import { ChatTestWorkspace } from '@/components/chat/ChatTestWorkspace';
import { getTimePeriod, nowUtc } from '@/lib/dates';
import { getEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export default function ChatTestPage() {
  const { APP_TIMEZONE } = getEnv();
  const initialPeriod = getTimePeriod(nowUtc(), APP_TIMEZONE);

  return <ChatTestWorkspace initialPeriod={initialPeriod} timeZone={APP_TIMEZONE} />;
}
