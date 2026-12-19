'use client';

import { Button } from '@/components/ui/Button';
import type { ToolCallLogDto, ToolCallLogStatus } from '@/validation/trace.schema';
import type { UsageRecordDto, UsageSummaryDto } from '@/validation/usage.schema';

interface TracePanelProps {
  traces: ToolCallLogDto[];
  isLoading: boolean;
  errorMessage?: string | null;
  usageSummary?: UsageSummaryDto;
  usageRecords?: UsageRecordDto[];
  onRefresh: () => void;
  onClose: () => void;
}

const TRACE_STATUS_STYLES: Record<ToolCallLogStatus, { label: string; className: string }> = {
  success: {
    label: 'success',
    className:
      'bg-[var(--priority-low-bg)] text-[var(--priority-low-fg)] border-[var(--border-color)]',
  },
  error: {
    label: 'error',
    className: 'bg-[var(--overdue-bg)] text-[var(--overdue-fg)] border-[var(--overdue-border)]',
  },
};

function safeFormatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function TracePanel({
  traces,
  isLoading,
  errorMessage,
  usageSummary,
  usageRecords = [],
  onRefresh,
  onClose,
}: TracePanelProps) {
  const latestUsage = usageRecords[0];

  return (
    <section
      aria-label="Execution trace panel"
      data-testid="trace-panel"
      className="mt-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3 text-xs text-[var(--text-color)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-color)]">
            Execution Trace ({traces.length})
          </h3>
          {usageSummary ? (
            <p className="mt-0.5 text-[11px] text-[var(--muted-color)]">
              Est. month spend: ₹{usageSummary.spentInr.toFixed(2)} / ₹{usageSummary.budgetInr} (
              {usageSummary.status})
              {latestUsage
                ? ` · Last run: ${latestUsage.totalTokens} tokens (${latestUsage.modelId})`
                : ''}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={onRefresh}>
            Refresh
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-2 rounded-[var(--radius-sm)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-2.5 py-1.5 text-xs text-[var(--overdue-fg)]"
        >
          {errorMessage}
        </p>
      ) : null}

      {isLoading ? (
        <p className="mt-2 text-xs text-[var(--muted-color)]">Loading tool execution traces...</p>
      ) : traces.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--muted-color)]">
          No tool execution traces recorded yet for this conversation.
        </p>
      ) : (
        <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto pr-1">
          {traces.map((entry) => {
            const badge = TRACE_STATUS_STYLES[entry.status];
            return (
              <li
                key={entry.id}
                className="rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-bg)] p-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="rounded bg-[var(--card-alt-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted-color)]">
                      Step {entry.stepIndex}
                    </span>
                    <code className="truncate font-mono text-[11px] font-semibold text-[var(--text-color)]">
                      {entry.toolName}
                    </code>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-[var(--muted-color)]">
                      {entry.durationMs}ms
                    </span>
                    <span
                      className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </div>

                <details className="mt-1.5">
                  <summary className="cursor-pointer select-none text-[11px] font-medium text-[var(--muted-color)] hover:text-[var(--text-color)]">
                    Inspect arguments &amp; output
                  </summary>
                  <div className="mt-1.5 space-y-1.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                        Arguments
                      </p>
                      <pre className="mt-0.5 max-h-24 overflow-x-auto whitespace-pre-wrap break-all rounded bg-[var(--card-alt-bg)] p-1.5 font-mono text-[11px]">
                        {safeFormatJson(entry.arguments)}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                        Result
                      </p>
                      <pre className="mt-0.5 max-h-28 overflow-x-auto whitespace-pre-wrap break-all rounded bg-[var(--card-alt-bg)] p-1.5 font-mono text-[11px]">
                        {safeFormatJson(entry.result)}
                      </pre>
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
