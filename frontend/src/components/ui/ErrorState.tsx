'use client';

import { CloudOff, RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ErrorStateProps {
  /** What failed to load, e.g. "Couldn't load your houses" */
  title: string;
  description?: string;
  /** Shows a Try again button */
  onRetry?: () => void;
  /** True while the retry is in flight */
  retrying?: boolean;
  /** Tighter spacing for use inside a list or card */
  compact?: boolean;
  className?: string;
}

/**
 * A load that failed. Deliberately unlike EmptyState: an empty list means
 * "there's nothing here", this means "we couldn't check".
 */
export default function ErrorState({
  title,
  description = 'Check your connection and try again.',
  onRetry,
  retrying = false,
  compact = false,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center text-center', compact ? 'px-4 py-6' : 'px-6 py-12', className)}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-red-50 text-red-600">
        <CloudOff className="size-6" aria-hidden />
      </span>
      <p className="mt-4 text-base font-semibold text-neutral-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-neutral-500">{description}</p>}
      {onRetry && (
        <button type="button" className="btn-secondary mt-5" onClick={onRetry} disabled={retrying}>
          <RotateCw className={cn('size-4', retrying && 'animate-spin')} aria-hidden />
          {retrying ? 'Trying again…' : 'Try again'}
        </button>
      )}
    </div>
  );
}
