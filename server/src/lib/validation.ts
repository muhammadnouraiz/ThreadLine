import { z } from 'zod';
import { isIsoDay } from './dates.js';

/** A calendar day as "YYYY-MM-DD". */
export const isoDay = z.string().refine(isIsoDay, 'Must be a real date in YYYY-MM-DD format');

/** A positive integer id from a route parameter such as /entries/:id. */
export const idParam = z.object({ id: z.coerce.number().int().positive() });

/** "#rrggbb" color. */
export const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Must be a hex color such as #6366f1')
  .transform((c) => c.toLowerCase());

/**
 * Task lines: trimmed, empty lines dropped, at least one left.
 * Each string becomes one bullet, in the given order.
 */
export const taskList = z
  .array(z.string().max(2000, 'A task can be at most 2000 characters'))
  .transform((tasks) => tasks.map((t) => t.trim()).filter((t) => t.length > 0))
  .refine((tasks) => tasks.length > 0, 'At least one task is required')
  .refine((tasks) => tasks.length <= 100, 'At most 100 tasks per entry');
