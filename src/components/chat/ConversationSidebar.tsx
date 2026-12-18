'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { ConversationDto } from '@/validation/conversation.schema';

interface ConversationSidebarProps {
  conversations: ConversationDto[];
  activeConversationId: string | null;
  isLoading: boolean;
  isBusy: boolean;
  errorMessage: string | null;
  onSelectConversation: (conversationId: string) => void | Promise<void>;
  onCreateConversation: () => void | Promise<void>;
  onRenameConversation: (conversationId: string, title: string) => Promise<void>;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onClose?: () => void;
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  isLoading,
  isBusy,
  errorMessage,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onClose,
}: ConversationSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);

  const [deletingConversation, setDeletingConversation] = useState<ConversationDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  function startRename(conv: ConversationDto) {
    setEditingId(conv.id);
    setRenameDraft(conv.title ?? 'New conversation');
    setRenameError(null);
  }

  async function handleRenameSubmit(event: FormEvent<HTMLFormElement>, conversationId: string) {
    event.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenameError('Title cannot be empty.');
      return;
    }
    setRenameError(null);
    setIsRenaming(true);
    try {
      await onRenameConversation(conversationId, trimmed);
      setEditingId(null);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Unable to rename conversation.');
    } finally {
      setIsRenaming(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingConversation) {
      return;
    }
    setDeleteError(null);
    setIsDeleting(true);
    try {
      await onDeleteConversation(deletingConversation.id);
      setDeletingConversation(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete conversation.');
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div
      role="region"
      aria-label="Conversation history"
      className="mt-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-2.5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
          Conversations ({conversations.length})
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isBusy}
            onClick={() => void onCreateConversation()}
          >
            New chat
          </Button>
          {onClose ? (
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          ) : null}
        </div>
      </div>

      {errorMessage ? (
        <p role="alert" className="mb-2 text-xs text-[var(--overdue-fg)]">
          {errorMessage}
        </p>
      ) : null}

      {isLoading ? (
        <p className="py-2 text-xs text-[var(--muted-color)]">Loading conversations...</p>
      ) : conversations.length === 0 ? (
        <p className="py-2 text-xs text-[var(--muted-color)]">
          No saved conversations yet. Send a message or click New chat to start.
        </p>
      ) : (
        <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
          {conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const displayTitle = conv.title || 'New conversation';

            if (editingId === conv.id) {
              return (
                <li
                  key={conv.id}
                  className="rounded-[var(--radius-sm)] border border-[var(--focus-ring)] bg-[var(--card-bg)] p-2"
                >
                  <form
                    onSubmit={(event) => void handleRenameSubmit(event, conv.id)}
                    className="space-y-1.5"
                  >
                    <label htmlFor={`rename-conv-${conv.id}`} className="sr-only">
                      Rename conversation
                    </label>
                    <input
                      id={`rename-conv-${conv.id}`}
                      type="text"
                      maxLength={200}
                      value={renameDraft}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      disabled={isRenaming}
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2 py-1 text-xs text-[var(--text-color)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                    />
                    {renameError ? (
                      <p role="alert" className="text-[11px] text-[var(--overdue-fg)]">
                        {renameError}
                      </p>
                    ) : null}
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isRenaming}
                        onClick={() => {
                          setEditingId(null);
                          setRenameError(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" size="sm" disabled={isRenaming}>
                        {isRenaming ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  </form>
                </li>
              );
            }

            return (
              <li
                key={conv.id}
                className={`flex items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1.5 text-xs ${
                  isActive
                    ? 'border-[var(--focus-ring)] bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                    : 'border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-color)]'
                }`}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onSelectConversation(conv.id)}
                  aria-current={isActive ? 'true' : undefined}
                  className="min-h-[36px] min-w-0 flex-1 cursor-pointer truncate text-left font-medium hover:underline disabled:cursor-not-allowed"
                  title={displayTitle}
                >
                  {displayTitle}
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    aria-label={`Rename conversation ${displayTitle}`}
                    onClick={() => startRename(conv)}
                  >
                    Rename
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={isBusy}
                    aria-label={`Delete conversation ${displayTitle}`}
                    onClick={() => {
                      setDeleteError(null);
                      setDeletingConversation(conv);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={deletingConversation !== null}
        title="Delete conversation?"
        description={
          deletingConversation
            ? `Permanently delete "${deletingConversation.title || 'New conversation'}" and all of its messages? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete conversation"
        busyLabel="Deleting..."
        isBusy={isDeleting}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingConversation(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
