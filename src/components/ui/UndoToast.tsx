'use client';

import { Button } from '@/components/ui/Button';

interface UndoToastProps {
  taskTitle?: string;
  count?: number;
  isBusy: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ taskTitle, count, isBusy, onUndo, onDismiss }: UndoToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] px-4 py-3 text-sm text-[var(--text-color)] shadow-[var(--shadow-floating)] sm:left-auto sm:right-6"
    >
      <p className="min-w-0 flex-1 truncate">
        {count !== undefined ? (
          <>
            Moved{' '}
            <span className="font-medium">
              {count} {count === 1 ? 'task' : 'tasks'}
            </span>{' '}
            to Trash.
          </>
        ) : (
          <>
            Moved <span className="font-medium">&ldquo;{taskTitle}&rdquo;</span> to Trash.
          </>
        )}
      </p>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          disabled={isBusy}
          onClick={onUndo}
          className="min-h-[44px] sm:min-h-[36px]"
        >
          {isBusy ? 'Restoring...' : 'Undo'}
        </Button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss undo notification"
          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-xs font-medium text-[var(--muted-color)] hover:bg-[var(--card-alt-bg)] hover:text-[var(--text-color)] sm:min-h-[36px] sm:min-w-[36px]"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
