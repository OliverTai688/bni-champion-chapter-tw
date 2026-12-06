import { cn } from '@/lib/utils';

/** Placeholder bar for route loading states. */
export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-tb-surf2', className)} aria-hidden="true" />;
}

/**
 * Shown by `loading.tsx` while a dynamic route renders on the server, so a click
 * switches the screen at once instead of waiting on the database.
 */
export function PageSkeleton({ variant = 'page' }: { variant?: 'page' | 'tab' | 'narrow' }) {
  return (
    <div role="status" aria-live="polite" className={cn('flex w-full flex-col gap-4', variant === 'narrow' && 'mx-auto max-w-[520px]')}>
      <span className="sr-only">載入中…</span>
      {variant !== 'tab' ? (
        <div className="flex flex-col gap-2">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-7 w-56" />
          <SkeletonBlock className="h-4 w-72 max-w-full" />
        </div>
      ) : null}
      <div className={cn('grid gap-2', variant === 'narrow' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4')}>
        <SkeletonBlock className="h-16" />
        <SkeletonBlock className="h-16" />
        <SkeletonBlock className="h-16" />
        <SkeletonBlock className="h-16" />
      </div>
      <SkeletonBlock className="h-64" />
      <SkeletonBlock className="h-32" />
    </div>
  );
}
