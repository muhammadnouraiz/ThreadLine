import { z } from 'zod';
import { isoDay } from './validation.js';

/**
 * The Threadline JSON backup format. Export writes it (Phase 4) and Import reads
 * it. Projects are referenced by name, not id, so a backup restores into any
 * database. Bump BACKUP_VERSION when the shape changes and keep reading old ones.
 */
export const BACKUP_VERSION = 1;

export const backupProject = z.object({
  name: z.string().trim().min(1).max(100),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  summary: z.string().max(5000).nullish(),
  isActive: z.boolean().optional(),
  folderRules: z.array(z.string().max(200)).optional(),
});

export const backupEntry = z.object({
  date: isoDay,
  endDate: isoDay.nullish(),
  project: z.string().trim().min(1).max(100).nullable(),
  status: z.enum(['DRAFT', 'APPROVED']).optional(),
  source: z.enum(['MANUAL', 'CLAUDE_CODE', 'ANTIGRAVITY', 'IMPORT']).optional(),
  folder: z.string().max(500).nullish(),
  branch: z.string().max(200).nullish(),
  tasks: z.array(z.string().trim().min(1).max(2000)).min(1).max(100),
});

export const backupFile = z.object({
  app: z.literal('threadline'),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exportedAt: z.string().optional(),
  projects: z.array(backupProject),
  entries: z.array(backupEntry),
});

export type BackupProject = z.infer<typeof backupProject>;
export type BackupEntry = z.infer<typeof backupEntry>;
export type BackupFile = z.infer<typeof backupFile>;
