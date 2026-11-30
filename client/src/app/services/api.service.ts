import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Entry,
  EntryChanges,
  EntryFilters,
  ImportBatch,
  ImportPreview,
  ImportResult,
  NewEntry,
  Project,
  ProjectInput,
} from '../core/models';

/** Every HTTP call the app makes goes through here. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // Projects

  listProjects(): Observable<Project[]> {
    return this.http.get<Project[]>('/api/projects');
  }

  createProject(input: ProjectInput): Observable<Project> {
    return this.http.post<Project>('/api/projects', input);
  }

  updateProject(id: number, changes: ProjectInput): Observable<Project> {
    return this.http.patch<Project>(`/api/projects/${id}`, changes);
  }

  deleteProject(id: number): Observable<void> {
    return this.http.delete<void>(`/api/projects/${id}`);
  }

  // Entries

  listEntries(filters: EntryFilters = {}): Observable<Entry[]> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<Entry[]>('/api/entries', { params });
  }

  createEntry(entry: NewEntry): Observable<Entry> {
    return this.http.post<Entry>('/api/entries', entry);
  }

  updateEntry(id: number, changes: EntryChanges): Observable<Entry> {
    return this.http.patch<Entry>(`/api/entries/${id}`, changes);
  }

  deleteEntry(id: number): Observable<void> {
    return this.http.delete<void>(`/api/entries/${id}`);
  }

  approveEntry(id: number): Observable<Entry> {
    return this.http.post<Entry>(`/api/entries/${id}/approve`, {});
  }

  approveAll(): Observable<{ approved: number; skipped: number }> {
    return this.http.post<{ approved: number; skipped: number }>('/api/entries/approve-all', {});
  }

  // Import

  previewImport(file: File): Observable<ImportPreview> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ImportPreview>('/api/import/preview', form);
  }

  confirmImport(preview: ImportPreview): Observable<ImportResult> {
    return this.http.post<ImportResult>('/api/import/confirm', {
      fileName: preview.fileName,
      kind: preview.kind,
      projects: preview.projects.map(({ isNew, entryCount, ...p }) => p),
      entries: preview.entries.filter((e) => !e.duplicate).map(({ duplicate, ...e }) => e),
    });
  }

  listImportBatches(): Observable<ImportBatch[]> {
    return this.http.get<ImportBatch[]>('/api/import/batches');
  }

  undoImport(batchId: number): Observable<{ removed: number }> {
    return this.http.delete<{ removed: number }>(`/api/import/${batchId}`);
  }
}

/** The server's { "error": "..." } message, or a plain fallback. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Cannot reach the Threadline server.';
    const body = err.error as { error?: string } | null;
    if (body && typeof body.error === 'string') return body.error;
    return `Request failed (${err.status}).`;
  }
  return 'Something went wrong.';
}
