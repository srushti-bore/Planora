'use client';

import { useId, type ReactNode } from 'react';
import { Button } from './Button';
import { ModalDialog } from './ModalDialog';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busyLabel?: string;
  isBusy?: boolean;
  errorMessage?: string | null;
  children?: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  busyLabel = 'Deleting...',
  isBusy = false,
  errorMessage = null,
  children,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const titleId = useId();

  return (
    <ModalDialog open={open} title={title} titleId={titleId} onClose={onCancel}>
      <p className="text-sm leading-relaxed text-[var(--muted-color)]">{description}</p>

      {children ? <div className="mt-4">{children}</div> : null}

      {errorMessage ? (
        <p
          role="alert"
          className="mt-4 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-sm text-[var(--overdue-fg)]"
        >
          {errorMessage}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={isBusy}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={isBusy}>
          {isBusy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </ModalDialog>
  );
}
