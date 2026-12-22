import { useEffect } from 'react';

export default function DrawnLine() {
  useEffect(() => {
    const line = document.querySelector<SVGElement>('.thread, .pipeline-line');
    if (!line || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pipeline = line.closest('.vet-pipeline');
    let frame = 0;
    const paint = () => {
      frame = 0;
      const rect = pipeline?.getBoundingClientRect();
      const progress = rect
        ? (innerHeight * 0.75 - rect.top) / rect.height
        : scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
      line.style.setProperty('--draw', String(Math.max(0, Math.min(1, progress))));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  return null;
}
