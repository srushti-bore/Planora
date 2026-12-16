'use client';

interface TaskStatsCardProps {
  total: number;
  pending: number;
  completed: number;
  isLoading: boolean;
}

export function TaskStatsCard({ total, pending, completed, isLoading }: TaskStatsCardProps) {
  const tiles = [
    {
      label: 'Total',
      value: total,
      bg: 'var(--card-alt-bg)',
      fg: 'var(--text-color)',
      labelColor: 'var(--muted-color)',
    },
    {
      label: 'Pending',
      value: pending,
      bg: 'var(--priority-medium-bg)',
      fg: 'var(--priority-medium-fg)',
      labelColor: 'var(--priority-medium-fg)',
    },
    {
      label: 'Completed',
      value: completed,
      bg: 'var(--priority-low-bg)',
      fg: 'var(--priority-low-fg)',
      labelColor: 'var(--priority-low-fg)',
    },
  ];

  return (
    <section
      aria-label="Task summary"
      className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="grid grid-cols-3 gap-2.5">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="flex flex-col items-center justify-center rounded-[var(--radius-md)] px-2 py-3 text-center"
            style={{ backgroundColor: tile.bg }}
          >
            <span className="text-xs font-medium" style={{ color: tile.labelColor }}>
              {tile.label}
            </span>
            <span className="mt-1 text-xl font-bold tabular-nums" style={{ color: tile.fg }}>
              {isLoading ? '–' : tile.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
