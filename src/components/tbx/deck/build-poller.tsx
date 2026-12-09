'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** Refreshes the progress page when the build moves on (PRD-007 R10). Stops once it is finished. */
export function DeckBuildPoller({ buildId, status }: { buildId: string; status: string }) {
  const router = useRouter();
  const last = useRef(status);

  useEffect(() => {
    last.current = status;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      try {
        const response = await fetch(`/api/deck-builds/${buildId}`, { cache: 'no-store' });
        if (response.ok) {
          const body = (await response.json()) as { status: string; active: boolean };
          if (body.status !== last.current) {
            last.current = body.status;
            router.refresh();
          }
          if (!body.active) stopped = true;
        }
      } catch {
        // Offline for a moment: try again on the next tick.
      }
      if (!stopped) timer = setTimeout(tick, 6000);
    };
    timer = setTimeout(tick, 4000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [buildId, status, router]);

  return null;
}
