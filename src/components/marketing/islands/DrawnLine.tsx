import { useEffect } from 'react';

export default function DrawnLine() {
  useEffect(() => {
    const path = document.querySelector<SVGPathElement>('.thread path');
    if (!path) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const length = path.getTotalLength();
    path.setAttribute('stroke-dasharray', `${length}`);

    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max <= 0 ? 1 : Math.min(1, Math.max(0, window.scrollY / max));
      path.setAttribute('stroke-dashoffset', `${length * (1 - progress)}`);
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return null;
}
