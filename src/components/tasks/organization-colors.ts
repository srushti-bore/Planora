import type { OrganizationColorKey } from '@/validation/organization.schema';

export interface OrganizationColorOption {
  key: OrganizationColorKey;
  label: string;
  bg: string;
  fg: string;
  dot: string;
}

export const ORGANIZATION_COLOR_OPTIONS: OrganizationColorOption[] = [
  {
    key: 'slate',
    label: 'Slate',
    bg: 'var(--org-slate-bg)',
    fg: 'var(--org-slate-fg)',
    dot: 'var(--org-slate-dot)',
  },
  {
    key: 'sky',
    label: 'Sky',
    bg: 'var(--org-sky-bg)',
    fg: 'var(--org-sky-fg)',
    dot: 'var(--org-sky-dot)',
  },
  {
    key: 'indigo',
    label: 'Indigo',
    bg: 'var(--org-indigo-bg)',
    fg: 'var(--org-indigo-fg)',
    dot: 'var(--org-indigo-dot)',
  },
  {
    key: 'amber',
    label: 'Amber',
    bg: 'var(--org-amber-bg)',
    fg: 'var(--org-amber-fg)',
    dot: 'var(--org-amber-dot)',
  },
  {
    key: 'rose',
    label: 'Rose',
    bg: 'var(--org-rose-bg)',
    fg: 'var(--org-rose-fg)',
    dot: 'var(--org-rose-dot)',
  },
  {
    key: 'violet',
    label: 'Violet',
    bg: 'var(--org-violet-bg)',
    fg: 'var(--org-violet-fg)',
    dot: 'var(--org-violet-dot)',
  },
];

export function getOrganizationColorStyle(colorKey: OrganizationColorKey): OrganizationColorOption {
  return (
    ORGANIZATION_COLOR_OPTIONS.find((option) => option.key === colorKey) ??
    ORGANIZATION_COLOR_OPTIONS[0]!
  );
}
