import { Directive, ElementRef, afterNextRender, effect, inject, input } from '@angular/core';
import { animate } from 'motion';

/** True when the user asked the OS for less motion; animations are skipped then. */
export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const EASE = [0.22, 1, 0.36, 1] as const; // soft ease-out

/**
 * Fades and lifts an element in when it first renders.
 * `appReveal="3"` delays it by 3 steps, so lists come in one after another.
 */
@Directive({ selector: '[appReveal]' })
export class Reveal {
  readonly appReveal = input<number | string>(0);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      if (reducedMotion()) return;
      const step = Number(this.appReveal()) || 0;
      animate(
        this.el.nativeElement,
        { opacity: [0, 1], y: [12, 0] },
        { duration: 0.45, delay: Math.min(step, 12) * 0.05, ease: EASE },
      );
    });
  }
}

/** Grows a bar from zero to its width (or height with `vertical`) when it first renders. */
@Directive({ selector: '[appGrow]' })
export class Grow {
  readonly appGrow = input<number | string>(0);
  readonly vertical = input(false);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      if (reducedMotion()) return;
      const prop = this.vertical() ? 'scaleY' : 'scaleX';
      this.el.nativeElement.style.transformOrigin = this.vertical() ? 'bottom' : 'left';
      animate(
        this.el.nativeElement,
        { [prop]: [0, 1] },
        { duration: 0.8, delay: 0.15 + (Number(this.appGrow()) || 0) * 0.04, ease: EASE },
      );
    });
  }
}

/** Counts a number up from zero when it first renders, then animates to each new value. */
@Directive({ selector: '[appCountUp]' })
export class CountUp {
  readonly appCountUp = input.required<number>();
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private shown = 0;
  private running?: { stop: () => void };

  constructor() {
    effect(() => {
      const target = this.appCountUp();
      const node = this.el.nativeElement;
      this.running?.stop();
      if (reducedMotion() || target === this.shown) {
        this.shown = target;
        node.textContent = target.toLocaleString();
        return;
      }
      this.running = animate(this.shown, target, {
        duration: 0.6,
        ease: EASE,
        onUpdate: (v) => {
          this.shown = Math.round(v);
          node.textContent = this.shown.toLocaleString();
        },
      });
    });
  }
}

/** Soft fade/lift for a page after navigation. */
export function enterPage(el: HTMLElement): void {
  if (reducedMotion()) return;
  animate(el, { opacity: [0, 1], y: [8, 0] }, { duration: 0.35, ease: EASE });
}
