import { useEffect } from 'react';

const LINES = {
  idle: 'Hi! Tell me what kind of work you want.',
  wave: 'I point you to vetted roles. You apply on the original site.',
  point: 'Start here: type a role or skill.',
  typing: 'Looks good. Press Search when you are ready.',
  celebrate: 'Nice! On the real site this opens your results.',
} as const;

type GuideState = keyof typeof LINES;

export default function CharacterGuide() {
  useEffect(() => {
    const root = document.querySelector('[data-character-root]');
    const char = root?.querySelector<HTMLElement>('[data-char]');
    const bubble = root?.querySelector<HTMLElement>('[data-bubble]');
    const input = document.querySelector<HTMLInputElement>('#q');
    const search = document.querySelector<HTMLElement>('.search');
    if (!char || !bubble || !search) return undefined;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let loggedFallback = false;
    let paused = false;

    const setState = (state: GuideState) => {
      char.dataset.state = state;
      bubble.textContent = LINES[state];
    };

    const onEnter = () => setState('point');
    const onLeave = () => setState(input?.value ? 'typing' : 'idle');
    const onInput = () => setState(input?.value ? 'typing' : 'idle');
    const onSubmit = () => setState('celebrate');
    const form = search.closest('form');

    search.addEventListener('pointerenter', onEnter);
    search.addEventListener('pointerleave', onLeave);
    input?.addEventListener('input', onInput);
    form?.addEventListener('submit', onSubmit);

    const hero = document.querySelector('.hero');
    const observer = new IntersectionObserver((entries) => {
      paused = entries.every((entry) => !entry.isIntersecting);
    });
    if (hero) observer.observe(hero);

    const onVisibility = () => {
      paused = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibility);

    const noteFallback = () => {
      if (loggedFallback) return;
      loggedFallback = true;
      console.info('Character guide is using the SVG. The Rive file is not on this deploy.');
    };

    const riveReady = document
      .querySelector('meta[name="rws-character-riv"]')
      ?.getAttribute('content');
    if (!reduced && riveReady === 'present') {
      void import('@rive-app/canvas')
        .then(({ Rive }) => {
          if (paused) {
            noteFallback();
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.className = 'char';
          canvas.setAttribute('aria-hidden', 'true');
          char.replaceWith(canvas);
          const runtime = new Rive({
            src: '/character.riv',
            canvas,
            artboard: 'Character',
            stateMachine: 'Guide',
            autoplay: true,
          });
          runtime.resizeDrawingSurfaceToCanvas();
        })
        .catch(() => {
          noteFallback();
        });
    } else if (!reduced) {
      noteFallback();
    }

    return () => {
      search.removeEventListener('pointerenter', onEnter);
      search.removeEventListener('pointerleave', onLeave);
      input?.removeEventListener('input', onInput);
      form?.removeEventListener('submit', onSubmit);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return null;
}
