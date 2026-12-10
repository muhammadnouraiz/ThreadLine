import { Component, computed, forwardRef, input, output, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { linesToTasks } from '../../core/tasks';

/**
 * Textarea where each line becomes one task. Works as a form control whose
 * value is the raw text; convert with linesToTasks() when saving.
 * Ctrl+Enter (or Cmd+Enter) emits `submitted`.
 */
@Component({
  selector: 'app-task-editor',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TaskEditor), multi: true }],
  template: `
    <textarea
      class="w-full rounded-md border border-slate-300 px-3 py-2 text-[13px] leading-6 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500 disabled:bg-slate-50"
      [rows]="rows()"
      [placeholder]="placeholder()"
      [value]="text()"
      [disabled]="disabled()"
      (input)="onInput($event)"
      (blur)="onTouched()"
      (keydown)="onKeydown($event)"
    ></textarea>
    <p class="mt-1 text-xs text-slate-500">
      One task per line · {{ count() }} {{ count() === 1 ? 'task' : 'tasks' }} · Ctrl+Enter to save
    </p>
  `,
})
export class TaskEditor implements ControlValueAccessor {
  readonly rows = input(5);
  readonly placeholder = input('Fixed the Zoom joining issue for recurring classes.');
  readonly submitted = output<void>();

  protected readonly text = signal('');
  protected readonly disabled = signal(false);
  protected readonly count = computed(() => linesToTasks(this.text()).length);

  private onChange: (value: string) => void = () => {};
  protected onTouched: () => void = () => {};

  writeValue(value: string | null): void {
    this.text.set(value ?? '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  protected onInput(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.text.set(value);
    this.onChange(value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.submitted.emit();
    }
  }
}
