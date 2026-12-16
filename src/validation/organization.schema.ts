import { z } from 'zod';

export const ORGANIZATION_COLOR_KEYS = [
  'slate',
  'sky',
  'indigo',
  'amber',
  'rose',
  'violet',
] as const;

export const organizationColorKeySchema = z.enum(ORGANIZATION_COLOR_KEYS);
export type OrganizationColorKey = z.infer<typeof organizationColorKeySchema>;

export const MAX_TAGS_PER_TASK = 20;
export const MAX_PROJECT_NAME_LENGTH = 80;
export const MAX_TAG_NAME_LENGTH = 40;
