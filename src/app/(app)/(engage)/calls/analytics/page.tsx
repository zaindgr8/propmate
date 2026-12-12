'use client';

import { CallStats } from '@/engage/components/voice/call-stats';

/** Analytics → Calls: every call stat for the chosen date range, plus buying intent. */
export default function CallAnalyticsPage() {
  return <CallStats full={false} />;
}
