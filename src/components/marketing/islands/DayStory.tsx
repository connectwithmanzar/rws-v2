import { useEffect } from 'react';
import { formatStoryClock, hourAt, storyChapterIndex } from '../../../lib/motion/story';

export default function DayStory() {
  useEffect(() => {
    const day = document.querySelector<HTMLElement>('[data-day]');
    const track = day?.querySelector<HTMLElement>('.day__track');
    const clock = day?.querySelector<HTMLElement>('[data-clock]');
    if (!day || !track) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    day.classList.add('scrub');
    const chapters = [...day.querySelectorAll<HTMLElement>('[data-chap]')];

    const nodes = [...day.querySelectorAll<HTMLElement>('[data-node]')];
    let frame = 0;
    const paint = () => {
      frame = 0;
      const rect = track.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const progress = total <= 0 ? 0 : Math.min(1, Math.max(0, -rect.top / total));
      day.dataset.progress = progress.toFixed(3);
      const index = storyChapterIndex(progress);
      day.style.setProperty('--draw', String(progress));
      nodes.forEach((node, i) => node.classList.toggle('on', i <= index));
      for (const chapter of chapters) {
        chapter.classList.toggle('is-active', Number(chapter.dataset.chap) === index);
      }
      if (clock) clock.textContent = formatStoryClock(hourAt(progress));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      day.classList.remove('scrub');
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return null;
}
