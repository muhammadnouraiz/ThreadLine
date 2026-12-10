/** Shapes returned by the Threadline API. Dates are "YYYY-MM-DD" strings. */

export type EntryStatus = 'DRAFT' | 'APPROVED';
export type EntrySource = 'MANUAL' | 'CLAUDE_CODE' | 'ANTIGRAVITY' | 'IMPORT';

export interface Project {
  id: number;
  name: string;
  color: string;
  summary: string | null;
  isActive: boolean;
  createdAt: string;
  folderRules: string[];
  entryCount: number;
}

export interface ProjectRef {
  id: number;
  name: string;
  color: string;
}

export interface Task {
  id: number;
  text: string;
  order: number;
}

export interface Entry {
  id: number;
  date: string;
  /** Last day of a multi-day entry; null for a single day. */
  endDate: string | null;
  status: EntryStatus;
  source: EntrySource;
  folder: string | null;
  branch: string | null;
  importBatchId: number | null;
  project: ProjectRef | null;
  tasks: Task[];
  createdAt: string;
  updatedAt: string;
}

export interface EntryFilters {
  status?: EntryStatus;
  project?: number | 'none';
  from?: string;
  to?: string;
  q?: string;
}

export interface NewEntry {
  date: string;
  projectId: number;
  tasks: string[];
  status?: EntryStatus;
}

export interface EntryChanges {
  date?: string;
  projectId?: number | null;
  tasks?: string[];
}

// Import

export interface ImportProject {
  name: string;
  color?: string;
  summary?: string | null;
  isActive?: boolean;
  folderRules?: string[];
}

export interface ImportEntry {
  date: string;
  endDate?: string | null;
  project: string | null;
  status?: EntryStatus;
  source?: EntrySource;
  folder?: string | null;
  branch?: string | null;
  tasks: string[];
}

export interface ImportPreview {
  fileName: string;
  kind: 'docx' | 'json';
  projects: (ImportProject & { isNew: boolean; entryCount: number })[];
  entries: (ImportEntry & { duplicate: boolean })[];
  warnings: string[];
  counts: { entries: number; new: number; duplicates: number; projects: number; newProjects: number };
}

export interface ImportResult {
  batchId: number;
  created: number;
  skipped: number;
  projectsCreated: number;
}

export interface ImportBatch {
  id: number;
  fileName: string;
  createdCount: number;
  skippedCount: number;
  uploadedAt: string;
  remainingEntries: number;
}

export interface ProjectInput {
  name?: string;
  color?: string;
  summary?: string | null;
  isActive?: boolean;
  folderRules?: string[];
}
