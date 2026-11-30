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

export interface ProjectInput {
  name?: string;
  color?: string;
  summary?: string | null;
  isActive?: boolean;
  folderRules?: string[];
}
