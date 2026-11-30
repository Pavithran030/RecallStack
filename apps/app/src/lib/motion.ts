import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';

gsap.registerPlugin(useGSAP, Flip);

export { gsap, useGSAP, Flip };

/**
 * Run a crisp, non-elastic GSAP transition only when the user does not prefer reduced motion.
 */
export function runReducedMotionSafe(callback: () => void): void {
  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    callback();
  });
}

/**
 * Animate vault cards cleanly across filter/tab state changes using GSAP Flip.
 */
export function captureFlipState(elements: Element[] | NodeListOf<Element>): Flip.FlipState | null {
  if (typeof window === 'undefined') return null;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  if (!elements || elements.length === 0) return null;
  return Flip.getState(elements);
}

export function playFlipFrom(state: Flip.FlipState | null): void {
  if (!state) return;
  Flip.from(state, {
    duration: 0.16,
    ease: 'power2.out',
    stagger: 0.015,
    absolute: false,
    prune: true,
  });
}
