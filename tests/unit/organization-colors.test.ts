import { describe, expect, it } from 'vitest';
import {
  getOrganizationColorStyle,
  ORGANIZATION_COLOR_OPTIONS,
} from '@/components/tasks/organization-colors';
import type { OrganizationColorKey } from '@/validation/organization.schema';

describe('organization-colors helpers', () => {
  it('exposes all six CSS-variable palette options without green accents', () => {
    expect(ORGANIZATION_COLOR_OPTIONS).toHaveLength(6);
    expect(ORGANIZATION_COLOR_OPTIONS.map((o) => o.key)).toEqual([
      'slate',
      'sky',
      'indigo',
      'amber',
      'rose',
      'violet',
    ]);

    for (const option of ORGANIZATION_COLOR_OPTIONS) {
      expect(option.bg).toContain(`--org-${option.key}-bg`);
      expect(option.fg).toContain(`--org-${option.key}-fg`);
      expect(option.dot).toContain(`--org-${option.key}-dot`);
    }
  });

  it('resolves exact color options and falls back to slate for unknown keys', () => {
    expect(getOrganizationColorStyle('indigo').label).toBe('Indigo');
    expect(getOrganizationColorStyle('rose').dot).toBe('var(--org-rose-dot)');

    const unknownFallback = getOrganizationColorStyle('unknown' as OrganizationColorKey);
    expect(unknownFallback.key).toBe('slate');
  });
});
