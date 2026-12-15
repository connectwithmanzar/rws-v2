import { useEffect } from 'react';
import { createSpring, SPRING_PRESETS, stepSpring } from '../../../lib/motion/spring';
import { subscribeTicker } from '../../../lib/motion/ticker';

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
    const form = input?.form;
    if (!char || !bubble || !form || !input) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const fine = matchMedia('(pointer: fine)');
    const events = new AbortController();
    const options = { signal: events.signal };
    const left = createSpring(130, SPRING_PRESETS.limb);
    const right = createSpring(50, SPRING_PRESETS.limb);
    const hop = createSpring(0, SPRING_PRESETS.hop);
    const gazeX = createSpring(0, SPRING_PRESETS.look);
    const gazeY = createSpring(0, SPRING_PRESETS.look);
    const springs = [left, right, hop, gazeX, gazeY];
    const body = char.querySelector('[data-body]');
    const armL = char.querySelector('[data-arm="l"]');
    const armR = char.querySelector('[data-arm="r"]');
    const eyes = char.querySelector('.ch-eyes');
    const pupils = char.querySelectorAll('[data-pupil]');
    let stop: (() => void) | undefined;
    let state: GuideState = 'idle';
    let waveEnd = 0;
    let idleTimer = 0;
    let poseTimer = 0;
    let blinkTimer = 0;
    let openTimer = 0;
    let submitTimer = 0;
    let continuing = false;

    function render() {
      armL?.setAttribute('transform', `rotate(${left.x} 74 196)`);
      armR?.setAttribute('transform', `rotate(${right.x} 206 196)`);
      body?.setAttribute('transform', `translate(0 ${hop.x})`);
      pupils.forEach((eye, i) => {
        eye.setAttribute('cx', String((i === 0 ? 118 : 162) + gazeX.x));
        eye.setAttribute('cy', String(150 + gazeY.x));
      });
    }
    function animate() {
      if (media.matches) {
        stop?.();
        stop = undefined;
        for (const s of springs) {
          s.x = s.t;
          s.v = 0;
        }
        render();
      } else if (!stop) {
        stop = subscribeTicker((dt, time) => {
          const waving = state === 'wave' && time < waveEnd;
          if (waving) right.t = -58 + 26 * Math.sin(time * 0.011);
          let settled = true;
          for (const s of springs) if (!stepSpring(s, dt)) settled = false;
          render();
          if (settled && !waving) {
            stop = undefined;
            return false;
          }
          return true;
        });
      }
    }
    const pose = (next: GuideState) => {
      clearTimeout(idleTimer);
      clearTimeout(poseTimer);
      state = next;
      char.dataset.state = next;
      bubble.textContent = LINES[next];
      left.t = 130;
      right.t = 50;
      if (next === 'point' || next === 'typing') {
        const box = char.getBoundingClientRect();
        const target = input.getBoundingClientRect();
        const x = target.left + target.width / 2 - box.left - (box.width * 74) / 280;
        const y = target.top + target.height / 2 - box.top - (box.height * 196) / 320;
        const angle = (Math.atan2(y, x) * 180) / Math.PI;
        left.t = angle < -90 ? angle + 360 : angle;
        if (!media.matches && !form.contains(document.activeElement) && !form.matches(':hover')) {
          poseTimer = window.setTimeout(() => pose('idle'), 4000);
        }
      } else if (next === 'wave') {
        right.t = -58;
        waveEnd = performance.now() + 1600;
        poseTimer = window.setTimeout(() => pose('idle'), 1600);
      } else if (next === 'celebrate') {
        left.t = 220;
        right.t = -40;
        hop.v = media.matches ? 0 : -520;
      } else if (!media.matches) {
        idleTimer = window.setTimeout(() => pose('point'), 6000);
      }
      animate();
    };
    function blink() {
      blinkTimer = window.setTimeout(
        () => {
          if (!document.hidden) {
            eyes?.setAttribute('transform', 'translate(0 150) scale(1 .12) translate(0 -150)');
            openTimer = window.setTimeout(() => eyes?.removeAttribute('transform'), 110);
          }
          blink();
        },
        2800 + Math.random() * 3200,
      );
    }
    function reset() {
      clearTimeout(blinkTimer);
      clearTimeout(openTimer);
      eyes?.removeAttribute('transform');
      pose('idle');
      if (!media.matches) blink();
    }
    reset();
    poseTimer = window.setTimeout(() => pose('wave'), 600);
    media.addEventListener('change', reset, options);
    char.addEventListener('pointerenter', () => pose('wave'), options);
    form.addEventListener('pointerenter', () => pose('point'), options);
    form.addEventListener('focusin', () => pose('point'), options);
    form.addEventListener(
      'pointerleave',
      () => {
        if (!form.contains(document.activeElement)) pose('idle');
      },
      options,
    );
    form.addEventListener(
      'focusout',
      (event) => {
        if (!(event.relatedTarget instanceof Node && form.contains(event.relatedTarget)))
          pose('idle');
      },
      options,
    );
    input.addEventListener('input', () => pose(input.value ? 'typing' : 'point'), options);
    window.addEventListener(
      'pointermove',
      (event) => {
        if (!fine.matches || media.matches || document.hidden) return;
        const box = char.getBoundingClientRect();
        if (box.bottom < 0 || box.top > innerHeight) return;
        const dx = event.clientX - box.left - box.width / 2;
        const dy = event.clientY - box.top - (box.height * 150) / 320;
        const scale = Math.max(40, Math.hypot(dx, dy) / 5.5);
        gazeX.t = dx / scale;
        gazeY.t = dy / scale;
        animate();
      },
      { ...options, passive: true },
    );
    form.addEventListener(
      'submit',
      (event) => {
        if (continuing || event.defaultPrevented) return;
        pose('celebrate');
        if (media.matches) return;
        event.preventDefault();
        clearTimeout(submitTimer);
        submitTimer = window.setTimeout(() => {
          continuing = true;
          form.requestSubmit(event.submitter);
          continuing = false;
        }, 240);
      },
      options,
    );
    const riveReady = document
      .querySelector('meta[name="rws-character-riv"]')
      ?.getAttribute('content');
    if (!media.matches && riveReady === 'present') {
      void import('@rive-app/canvas')
        .then(({ Rive }) => {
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
          /* The inline illustration remains available. */
        });
    }
    return () => {
      events.abort();
      [idleTimer, poseTimer, blinkTimer, openTimer, submitTimer].forEach(clearTimeout);
      stop?.();
    };
  }, []);
  return null;
}
