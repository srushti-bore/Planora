'use client';

import { Button } from '@/components/ui/Button';

interface BulkActionBarProps {
  selectedCount: number;
  pendingSelectedCount: number;
  visibleCount: number;
  maxSelectable: number;
  busyAction: 'complete' | 'trash' | null;
  noticeMessage: string | null;
  errorMessage: string | null;
  onSelectAll: () => void;
  onClear: () => void;
  onComplete: () => void;
  onTrash: () => void;
  onCancel: () => void;
}

export function BulkActionBar({
  selectedCount,
  pendingSelectedCount,
  visibleCount,
  maxSelectable,
  busyAction,
  noticeMessage,
  errorMessage,
  onSelectAll,
  onClear,
  onComplete,
  onTrash,
  onCancel,
}: BulkActionBarProps) {
  const isBusy = busyAction !== null;
  const selectAllCap = Math.min(visibleCount, maxSelectable);
  const allCapSelected = selectAllCap > 0 && selectedCount >= selectAllCap;

  return (
    <div
      role="region"
      aria-label="Bulk task actions"
      className="sticky top-3 z-20 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] px-4 py-3 shadow-[var(--shadow-floating)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-live="polite"
            className="inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--card-alt-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--text-color)]"
          >
            {selectedCount} selected
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={isBusy || visibleCount === 0 || allCapSelected}
            onClick={onSelectAll}
            className="min-h-[44px] sm:min-h-[36px]"
          >
            {visibleCount > maxSelectable ? `Select first ${maxSelectable}` : 'Select all'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={isBusy || selectedCount === 0}
            onClick={onClear}
            className="min-h-[44px] sm:min-h-[36px]"
          >
            Clear
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={isBusy || selectedCount === 0 || pendingSelectedCount === 0}
            onClick={onComplete}
            className="min-h-[44px] sm:min-h-[36px]"
          >
            {busyAction === 'complete'
              ? 'Completing...'
              : pendingSelectedCount > 0
                ? `Complete (${pendingSelectedCount})`
                : 'Complete'}
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={isBusy || selectedCount === 0}
            onClick={onTrash}
            className="min-h-[44px] sm:min-h-[36px]"
          >
            {busyAction === 'trash'
              ? 'Moving...'
              : selectedCount > 0
                ? `Move to Trash (${selectedCount})`
                : 'Move to Trash'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={onCancel}
            className="min-h-[44px] sm:min-h-[36px]"
          >
            Done
          </Button>
        </div>
      </div>

      {noticeMessage ? (
        <p role="status" className="mt-2 text-xs text-[var(--muted-color)]">
          {noticeMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p
          role="alert"
          className="mt-2 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-xs text-[var(--overdue-fg)]"
        >
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
