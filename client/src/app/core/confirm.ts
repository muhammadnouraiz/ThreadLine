import { Component, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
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
  /**
   * Ask for the app password and run this with it. The dialog stays open
   * (showing the error) until it succeeds or the user cancels; throw an Error
   * with a readable message on failure.
   */
  withPassword?: (password: string) => Promise<void>;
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
  imports: [FormsModule],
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
          @if (d.withPassword) {
            <form class="mt-4" (submit)="$event.preventDefault(); close(true)">
              <label class="block text-[12px] font-medium text-slate-600" for="confirm-password">Enter your password to confirm</label>
              <input
                #pw
                id="confirm-password"
                type="password"
                autocomplete="current-password"
                class="input mt-1.5 w-full"
                [class.!border-red-400]="error()"
                [ngModel]="password()"
                (ngModelChange)="password.set($event); error.set(null)"
                name="password"
                [disabled]="busy()"
              />
              @if (error()) {
                <p #err class="mt-1.5 text-[12px] text-red-600">{{ error() }}</p>
              }
            </form>
          }
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn-secondary" [disabled]="busy()" (click)="close(false)">{{ d.cancelText ?? 'Cancel' }}</button>
            <button
              #ok
              type="button"
              [class]="
                d.danger
                  ? 'inline-flex items-center justify-center rounded-lg bg-red-600 px-3.5 py-[7px] text-[13px] font-medium text-white shadow-sm shadow-red-600/20 transition-all duration-200 hover:-translate-y-px hover:bg-red-700 active:translate-y-0 focus:outline-none focus-visible:ring-4 focus-visible:ring-red-200'
                  : 'btn-primary'
              "
              [disabled]="busy() || (!!d.withPassword && !password())"
              [class.opacity-50]="busy() || (!!d.withPassword && !password())"
              (click)="close(true)"
            >
              @if (busy()) {
                <svg viewBox="0 0 24 24" class="mr-1.5 h-3.5 w-3.5 animate-spin" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 3a9 9 0 1 0 9 9" /></svg>
              }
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
  private readonly pw = viewChild<ElementRef<HTMLInputElement>>('pw');
  protected readonly password = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  private closing = false;

  constructor() {
    // Show the service's dialog; animate in once the elements exist.
    effect(() => {
      const d = this.service.current();
      if (d && d !== this.dialog()) {
        this.closing = false;
        this.password.set('');
        this.error.set(null);
        this.busy.set(false);
        this.dialog.set(d);
      }
    });
    effect(() => {
      const panel = this.panel()?.nativeElement;
      const backdrop = this.backdrop()?.nativeElement;
      if (!panel || !backdrop) return;
      (this.pw() ?? this.ok())?.nativeElement.focus();
      if (reducedMotion()) return;
      animate(backdrop, { opacity: [0, 1] }, { duration: 0.2 });
      animate(panel, { opacity: [0, 1], scale: [0.94, 1], y: [10, 0] }, { duration: 0.32, ease: EASE });
    });
  }

  protected async close(result: boolean): Promise<void> {
    const d = this.dialog();
    if (!d || this.closing || this.busy()) return;
    if (result && d.withPassword) {
      if (!this.password()) return;
      this.busy.set(true);
      this.error.set(null);
      try {
        await d.withPassword(this.password());
      } catch (e) {
        this.busy.set(false);
        this.error.set(e instanceof Error ? e.message : 'Something went wrong.');
        this.password.set('');
        setTimeout(() => this.pw()?.nativeElement.focus());
        const panel = this.panel()?.nativeElement;
        if (panel && !reducedMotion()) animate(panel, { x: [0, -8, 8, -5, 5, 0] }, { duration: 0.35 });
        return;
      }
      this.busy.set(false);
    }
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
    if (event.key === 'Escape' && !this.busy()) {
      event.preventDefault();
      this.close(false);
    }
  }
}

/** Runs a delete request for `withPassword`, turning an HTTP error into a readable Error for the dialog. */
export async function run(request: Observable<unknown>): Promise<void> {
  try {
    await firstValueFrom(request, { defaultValue: undefined });
  } catch (err) {
    const message = err instanceof HttpErrorResponse && typeof err.error?.error === 'string' ? err.error.error : 'Could not delete. Check your connection and try again.';
    throw new Error(message);
  }
}
