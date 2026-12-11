import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, mergeMap, throwError } from 'rxjs';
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

  getProject(id: number): Observable<Project> {
    return this.http.get<Project>(`/api/projects/${id}`);
  }

  createProject(input: ProjectInput): Observable<Project> {
    return this.http.post<Project>('/api/projects', input);
  }

  updateProject(id: number, changes: ProjectInput): Observable<Project> {
    return this.http.patch<Project>(`/api/projects/${id}`, changes);
  }

  /** Deletes the project and all its entries; needs the app password. */
  deleteProject(id: number, password: string): Observable<{ removedEntries: number }> {
    return this.http.delete<{ removedEntries: number }>(`/api/projects/${id}`, { body: { password } });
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

  deleteEntry(id: number, password: string): Observable<void> {
    return this.http.delete<void>(`/api/entries/${id}`, { body: { password } });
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

  undoImport(batchId: number, password: string): Observable<{ removed: number }> {
    return this.http.delete<{ removed: number }>(`/api/import/${batchId}`, { body: { password } });
  }

  // Export

  /** Downloads the Word report; resolves to the saved file name. */
  downloadWordReport(options: { from?: string; to?: string; projects?: number[]; drafts?: boolean }): Observable<string> {
    let params = new HttpParams();
    if (options.from) params = params.set('from', options.from);
    if (options.to) params = params.set('to', options.to);
    if (options.projects?.length) params = params.set('projects', options.projects.join(','));
    if (options.drafts) params = params.set('drafts', 'true');
    return this.download('/api/export/docx', params, 'Work_Report.docx');
  }

  /** Downloads the full JSON backup; resolves to the saved file name. */
  downloadBackup(): Observable<string> {
    return this.download('/api/export/json', new HttpParams(), 'threadline-backup.json');
  }

  private download(url: string, params: HttpParams, fallbackName: string): Observable<string> {
    return this.http.get(url, { params, responseType: 'blob', observe: 'response' }).pipe(
      map((res) => {
        const header = res.headers.get('Content-Disposition') ?? '';
        const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header)?.[1] ?? fallbackName;
        saveBlob(res.body!, decodeURIComponent(name));
        return decodeURIComponent(name);
      }),
      // Error bodies arrive as Blobs here; turn them back into { error } JSON.
      catchError((err: unknown) => {
        if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
          return from(err.error.text()).pipe(
            mergeMap((text) => {
              let body: unknown = null;
              try {
                body = JSON.parse(text);
              } catch {
                // not JSON; keep null
              }
              return throwError(
                () => new HttpErrorResponse({ error: body, status: err.status, statusText: err.statusText, url: err.url ?? undefined }),
              );
            }),
          );
        }
        return throwError(() => err);
      }),
    );
  }
}

/** Hands a downloaded file to the browser's save flow. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
