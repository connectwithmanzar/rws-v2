import { useEffect } from 'react';
import { conceptChips, conceptJobsHref, parseConcept } from '../../../lib/marketing/concept';

export default function AiConcept() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-concept]');
    const input = root?.querySelector<HTMLTextAreaElement>('[data-concept-input]');
    const chips = root?.querySelector<HTMLElement>('[data-concept-chips]');
    const link = root?.querySelector<HTMLAnchorElement>('[data-concept-link]');
    if (!root || !input || !chips || !link) return undefined;

    const paint = () => {
      const filters = parseConcept(input.value);
      chips.replaceChildren();
      for (const label of conceptChips(filters)) {
        const item = document.createElement('li');
        item.textContent = label;
        chips.appendChild(item);
      }
      link.href = conceptJobsHref(filters, input.value);
    };

    const onChip = (event: Event) => {
      const target = event.currentTarget;
      if (!(target instanceof HTMLButtonElement)) return;
      input.value = target.dataset.prompt ?? '';
      paint();
    };

    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-prompt]')];
    for (const button of buttons) button.addEventListener('click', onChip);
    input.addEventListener('input', paint);
    paint();

    return () => {
      for (const button of buttons) button.removeEventListener('click', onChip);
      input.removeEventListener('input', paint);
    };
  }, []);

  return null;
}
