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

    const onScroll = () => {
      const rect = track.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const progress = total <= 0 ? 0 : Math.min(1, Math.max(0, -rect.top / total));
      day.dataset.progress = progress.toFixed(3);
      const index = storyChapterIndex(progress);
      for (const chapter of chapters) {
        chapter.classList.toggle('is-active', Number(chapter.dataset.chap) === index);
      }
      if (clock) clock.textContent = formatStoryClock(hourAt(progress));
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return null;
}
