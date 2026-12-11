import { Component, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';
import { animate } from 'motion';
import { reducedMotion } from './motion';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Button text, e.g. "Delete". */
  confirmText?: string;
  cancelText?: string;
  /** Red button and warning icon for destructive actions (default true). */
  danger?: boolean;
}

interface OpenDialog extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/** Themed replacement for window.confirm(): `if (!(await confirmer.ask({...}))) return;` */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly current = signal<OpenDialog | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    this.current()?.resolve(false);
    return new Promise((resolve) => this.current.set({ danger: true, ...options, resolve }));
  }
}

const EASE = [0.22, 1, 0.36, 1] as const;

/** Renders the open confirmation, with a soft fade/scale in and out. Mounted once in the app root. */
@Component({
  selector: 'app-confirm-dialog',
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    @if (dialog(); as d) {
      <div class="fixed inset-0 z-[100] grid place-items-center p-4" role="presentation">
        <div #backdrop class="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]" (click)="close(false)"></div>
        <div
          #panel
          role="alertdialog"
          aria-modal="true"
          [attr.aria-labelledby]="'confirm-title'"
          class="relative w-full max-w-[400px] rounded-xl border border-slate-200 bg-white p-5 shadow-[0_24px_60px_-12px_rgba(15,23,42,0.45)]"
        >
          <div class="flex gap-3.5">
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-full"
              [class]="d.danger ? 'bg-red-50 text-red-600' : 'bg-violet-50 text-violet-600'"
            >
              <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                @if (d.danger) {
                  <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                } @else {
                  <circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" />
                }
              </svg>
            </span>
            <div class="min-w-0 pt-0.5">
              <h2 id="confirm-title" class="text-[15px] font-semibold text-slate-900">{{ d.title }}</h2>
              @if (d.message) {
                <p class="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-slate-500">{{ d.message }}</p>
              }
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn-secondary" (click)="close(false)">{{ d.cancelText ?? 'Cancel' }}</button>
            <button
              #ok
              type="button"
              [class]="
                d.danger
                  ? 'inline-flex items-center justify-center rounded-lg bg-red-600 px-3.5 py-[7px] text-[13px] font-medium text-white shadow-sm shadow-red-600/20 transition-all duration-200 hover:-translate-y-px hover:bg-red-700 active:translate-y-0 focus:outline-none focus-visible:ring-4 focus-visible:ring-red-200'
                  : 'btn-primary'
              "
              (click)="close(true)"
            >
              {{ d.confirmText ?? 'Confirm' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialog {
  private readonly service = inject(ConfirmService);
  protected readonly dialog = signal<OpenDialog | null>(null);
  private readonly backdrop = viewChild<ElementRef<HTMLElement>>('backdrop');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly ok = viewChild<ElementRef<HTMLButtonElement>>('ok');
  private closing = false;

  constructor() {
    // Show the service's dialog; animate in once the elements exist.
    effect(() => {
      const d = this.service.current();
      if (d && d !== this.dialog()) {
        this.closing = false;
        this.dialog.set(d);
      }
    });
    effect(() => {
      const panel = this.panel()?.nativeElement;
      const backdrop = this.backdrop()?.nativeElement;
      if (!panel || !backdrop) return;
      this.ok()?.nativeElement.focus();
      if (reducedMotion()) return;
      animate(backdrop, { opacity: [0, 1] }, { duration: 0.2 });
      animate(panel, { opacity: [0, 1], scale: [0.94, 1], y: [10, 0] }, { duration: 0.32, ease: EASE });
    });
  }

  protected async close(result: boolean): Promise<void> {
    const d = this.dialog();
    if (!d || this.closing) return;
    this.closing = true;
    const panel = this.panel()?.nativeElement;
    const backdrop = this.backdrop()?.nativeElement;
    if (panel && backdrop && !reducedMotion()) {
      await Promise.all([
        animate(backdrop, { opacity: 0 }, { duration: 0.18 }),
        animate(panel, { opacity: 0, scale: 0.96, y: 6 }, { duration: 0.18, ease: 'easeIn' }),
      ]);
    }
    this.dialog.set(null);
    if (this.service.current() === d) this.service.current.set(null);
    d.resolve(result);
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.dialog()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(false);
    }
  }
}
