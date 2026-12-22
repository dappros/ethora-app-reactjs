import cn from 'classnames';
import { ReactNode, useEffect, useRef, useState } from 'react';

interface Props {
  children: ReactNode;
  className?: string;
  on?: 'surface' | 'page';
}

export function ScrollHint({ children, className, on = 'surface' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const strip = () => ref.current?.firstElementChild as HTMLElement | null;

  useEffect(() => {
    const el = strip();
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      // Right to left, scrollLeft runs from 0 (the start, on the right) to -max.
      const fromLeft = getComputedStyle(el).direction === 'rtl' ? max + el.scrollLeft : el.scrollLeft;
      const left = fromLeft > 4;
      const right = fromLeft < max - 4;
      setMore((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(el);
    const content = new MutationObserver(update);
    content.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      el.removeEventListener('scroll', update);
      resize.disconnect();
      content.disconnect();
    };
  }, []);

  const scroll = (direction: 1 | -1) => {
    const el = strip();
    el?.scrollBy({ left: direction * el.clientWidth * 0.7, behavior: 'smooth' });
  };

  const arrow = (side: 'left' | 'right') => (
    <div
      className={cn(
        'pointer-events-none absolute inset-y-0 z-10 flex w-14 items-center to-transparent',
        on === 'page' ? 'from-page' : 'from-white',
        side === 'right' ? 'right-0 justify-end bg-gradient-to-l' : 'left-0 justify-start bg-gradient-to-r'
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`scroll-hint-${side}`}
        onClick={() => scroll(side === 'right' ? 1 : -1)}
        className="pointer-events-auto flex size-7 items-center justify-center rounded-full border border-gray-300 bg-white text-brand-500 shadow"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d={side === 'right' ? 'M5 2l5 5-5 5' : 'M9 2L4 7l5 5'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );

  return (
    <div ref={ref} className={cn('relative min-w-0', className)}>
      {children}
      {more.left && arrow('left')}
      {more.right && arrow('right')}
    </div>
  );
}
