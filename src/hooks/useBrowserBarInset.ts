import { useEffect } from 'react';

export function useBrowserBarInset() {
  useEffect(() => {
    const root = document.documentElement;
    const update = () => {
      const top = Math.max(0, parseFloat(document.body.style.top) || 0);
      root.style.setProperty('--browser-bar', `${top}px`);
      root.classList.toggle('has-browser-bar', top > 0);
      // Already scrolled under the bar before the layout made room for it.
      if (top > 0 && window.scrollY <= top) window.scrollTo(0, 0);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    return () => {
      observer.disconnect();
      root.style.removeProperty('--browser-bar');
      root.classList.remove('has-browser-bar');
    };
  }, []);
}
