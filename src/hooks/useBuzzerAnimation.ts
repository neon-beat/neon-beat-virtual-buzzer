import { useEffect, useRef } from 'react';
import type { BuzzerPattern } from './useBuzzerWs';

/**
 * Drives a CSS opacity animation on `ref` directly via requestAnimationFrame,
 * implementing the wave and blink LED patterns using period_ms and dc from
 * the server's BuzzerOutboundMessage.
 *
 * Wave:  opacity oscillates between (1 - dc) and 1.0 over period_ms milliseconds.
 * Blink: opacity is 1.0 for the first dc fraction of each period, then 0.04.
 * Off:   opacity set to 0.12 (nearly dark).
 */
export function useBuzzerAnimation(
  ref: React.RefObject<HTMLElement | null>,
  pattern: BuzzerPattern | null,
) {
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;

    const cancel = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      startRef.current = null;
    };

    if (!el) { cancel(); return; }

    if (!pattern || pattern.type === 'off') {
      cancel();
      el.style.opacity = '0.12';
      return;
    }

    const { period_ms, dc, duration_ms } = pattern.details;

    const tick = (ts: number) => {
      if (startRef.current === null) startRef.current = ts;
      const elapsed = ts - startRef.current;

      if (duration_ms > 0 && elapsed >= duration_ms) {
        cancel();
        el.style.opacity = '1';
        return;
      }

      const phase = (elapsed % period_ms) / period_ms; // 0 – 1

      let opacity: number;
      if (pattern.type === 'wave') {
        // Breathe between (1 - dc) and 1.0, centred on a cosine
        const cosine01 = (1 - Math.cos(2 * Math.PI * phase)) / 2; // 0 at 0, peaks at 0.5
        opacity = (1 - dc) + dc * cosine01;
      } else {
        // Blink: full brightness for the first dc fraction, nearly dark for the rest
        opacity = phase < dc ? 1 : 0.04;
      }

      el.style.opacity = String(opacity);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return cancel;
  }, [ref, pattern]);
}
