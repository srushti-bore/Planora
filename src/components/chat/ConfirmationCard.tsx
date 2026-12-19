'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type {
  CancelActionResponseDto,
  ConfirmActionResponseDto,
  PendingActionDto,
  PendingActionStatus,
} from '@/validation/confirmation.schema';
import { ConfirmationApiError } from './confirmation-client';

interface ConfirmationCardProps {
  confirmationId: string;
  taskTitle: string;
  recurrenceScope?: string;
  expiresAt?: string;
  persistedAction?: PendingActionDto;
  onConfirm: (id: string) => Promise<ConfirmActionResponseDto>;
  onCancel: (id: string) => Promise<CancelActionResponseDto>;
}

const STATUS_BADGE: Record<PendingActionStatus, { label: string; className: string }> = {
  PENDING: {
    label: 'Awaiting confirmation',
    className:
      'bg-[var(--priority-medium-bg)] text-[var(--priority-medium-fg)] border-[var(--border-color)]',
  },
  CONFIRMED: {
    label: 'Confirmed & deleted',
    className:
      'bg-[var(--priority-low-bg)] text-[var(--priority-low-fg)] border-[var(--border-color)]',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-[var(--card-bg)] text-[var(--muted-color)] border-[var(--border-color)]',
  },
  EXPIRED: {
    label: 'Expired',
    className: 'bg-[var(--overdue-bg)] text-[var(--overdue-fg)] border-[var(--overdue-border)]',
  },
};

function isValidStatus(value: unknown): value is PendingActionStatus {
  return (
    value === 'PENDING' || value === 'CONFIRMED' || value === 'CANCELLED' || value === 'EXPIRED'
  );
}

function formatExpiryTime(iso: string | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ConfirmationCard({
  confirmationId,
  taskTitle,
  recurrenceScope = 'occurrence',
  expiresAt,
  persistedAction,
  onConfirm,
  onCancel,
}: ConfirmationCardProps) {
  const [localStatus, setLocalStatus] = useState<PendingActionStatus | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expiredByClock, setExpiredByClock] = useState(false);

  const effectiveExpiresAt = persistedAction?.expiresAt ?? expiresAt;
  const serverOrLocalStatus: PendingActionStatus =
    localStatus ?? persistedAction?.status ?? 'PENDING';
  const effectiveStatus: PendingActionStatus =
    serverOrLocalStatus === 'PENDING' && expiredByClock ? 'EXPIRED' : serverOrLocalStatus;

  useEffect(() => {
    if (!effectiveExpiresAt || serverOrLocalStatus !== 'PENDING') {
      return;
    }
    const deadlineMs = Date.parse(effectiveExpiresAt);
    if (Number.isNaN(deadlineMs)) {
      return;
    }
    const remainingMs = deadlineMs - Date.now();
    const delayMs = remainingMs <= 0 ? 0 : Math.min(remainingMs, 2_147_483_647);
    const timer = window.setTimeout(() => {
      setExpiredByClock(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [effectiveExpiresAt, serverOrLocalStatus]);

  async function handleConfirm() {
    if (isSubmitting || effectiveStatus !== 'PENDING') return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      const result = await onConfirm(confirmationId);
      setLocalStatus(result.action.status);
    } catch (err) {
      if (err instanceof ConfirmationApiError) {
        if (err.status === 409 && isValidStatus(err.actionStatus)) {
          setLocalStatus(err.actionStatus);
        }
        setActionError(err.message);
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to confirm deletion.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancel() {
    if (isSubmitting || effectiveStatus !== 'PENDING') return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      const result = await onCancel(confirmationId);
      setLocalStatus(result.action.status);
    } catch (err) {
      if (err instanceof ConfirmationApiError) {
        if (err.status === 409 && isValidStatus(err.actionStatus)) {
          setLocalStatus(err.actionStatus);
        }
        setActionError(err.message);
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to cancel confirmation.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const badge = STATUS_BADGE[effectiveStatus];
  const expiryLabel = formatExpiryTime(effectiveExpiresAt);
  const scopeLabel = recurrenceScope === 'series' ? 'entire recurring series' : 'task';

  return (
    <div
      data-testid="confirmation-card"
      data-confirmation-status={effectiveStatus}
      className="mt-2 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-bg)] p-3 text-xs text-[var(--text-color)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[var(--text-color)]">
          Delete {scopeLabel}: &ldquo;{taskTitle}&rdquo;
        </span>
        <span
          className={`inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {effectiveStatus === 'PENDING' ? (
        <p className="mt-1.5 text-xs text-[var(--muted-color)]">
          This action has not run yet. Confirm to permanently move it to trash
          {expiryLabel ? ` (expires at ${expiryLabel})` : ' (expires in 10 minutes)'}.
        </p>
      ) : null}

      {actionError ? (
        <p
          role="alert"
          className="mt-2 rounded-[var(--radius-sm)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-2.5 py-1.5 text-xs text-[var(--overdue-fg)]"
        >
          {actionError}
        </p>
      ) : null}

      {effectiveStatus === 'PENDING' ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="danger"
            size="sm"
            className="min-h-[40px]"
            disabled={isSubmitting}
            aria-label={`Confirm delete ${taskTitle}`}
            onClick={() => void handleConfirm()}
          >
            {isSubmitting ? 'Processing...' : 'Confirm delete'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-[40px]"
            disabled={isSubmitting}
            aria-label={`Cancel delete ${taskTitle}`}
            onClick={() => void handleCancel()}
          >
            Cancel
          </Button>
        </div>
      ) : null}
    </div>
  );
}
