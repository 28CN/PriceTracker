'use client';

import { Info } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const VIEWPORT_MARGIN = 8;

function clampTipShift(left: number, right: number, viewportWidth: number, margin: number): number {
  const maxRight = viewportWidth - margin;
  if (right > maxRight) {
    const shift = maxRight - right;
    return Math.round(left + shift < margin ? margin - left : shift);
  }
  if (left < margin) {
    const shift = margin - left;
    return Math.round(right + shift > maxRight ? maxRight - right : shift);
  }
  return 0;
}

export default function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  // A tap or click fires focus/mouseenter (which open the tip) just before
  // click. Without this, that click would toggle the tip straight back shut.
  const openedAt = useRef(0);
  const show = () => {
    if (!open) openedAt.current = Date.now();
    setOpen(true);
  };

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    const trigger = buttonRef.current;
    const bubble = bubbleRef.current;
    if (!trigger || !bubble) return;

    const position = () => {
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const triggerRect = trigger.getBoundingClientRect();
      if (triggerRect.left + triggerRect.width / 2 > viewportWidth / 2) {
        bubble.dataset.align = 'right';
      } else {
        delete bubble.dataset.align;
      }
      bubble.style.setProperty('--info-tip-shift', '0px');
      const bubbleRect = bubble.getBoundingClientRect();
      const shift = clampTipShift(bubbleRect.left, bubbleRect.right, viewportWidth, VIEWPORT_MARGIN);
      bubble.style.setProperty('--info-tip-shift', `${shift}px`);
    };

    position();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [open]);

  return (
    <span className="info-tip" onMouseEnter={show} onMouseLeave={() => setOpen(false)}>
      <button
        ref={buttonRef}
        type="button"
        className="info-tip-button"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => {
          if (open && Date.now() - openedAt.current < 400) return;
          if (!open) openedAt.current = Date.now();
          setOpen((v) => !v);
        }}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            e.nativeEvent.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      <span ref={bubbleRef} id={id} role="tooltip" className="info-tip-bubble" hidden={!open}>
        {children}
      </span>
    </span>
  );
}
