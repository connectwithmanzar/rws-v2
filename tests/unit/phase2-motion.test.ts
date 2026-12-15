import { describe, expect, it } from 'vitest';
import { conceptChips, conceptJobsHref, parseConcept } from '../../src/lib/marketing/concept';
import { SPRING_PRESETS, createSpring, settleSpring } from '../../src/lib/motion/spring';
import { STORY_KEYFRAMES, hourAt } from '../../src/lib/motion/story';

describe('origami springs', () => {
  it.each(Object.entries(SPRING_PRESETS))('settles the %s preset', (_name, preset) => {
    const spring = createSpring(0, preset);
    spring.t = 100;
    settleSpring(spring);
    expect(Math.abs(spring.x - 100)).toBeLessThan(0.05);
    expect(Math.abs(spring.v)).toBeLessThan(0.05);
  });
});

describe('day story clock', () => {
  it('hits the sample keyframes', () => {
    for (const [progress, hour] of STORY_KEYFRAMES) {
      expect(hourAt(progress)).toBeCloseTo(hour, 5);
    }
  });
});

describe('scripted search concept', () => {
  it('maps the two sample chips onto job filters', () => {
    const support = parseConcept('Part-time support, evenings, pay stated');
    expect(support).toEqual({
      type: 'part-time',
      hours: 'evenings',
      field: 'support',
      payStated: true,
    });
    expect(conceptChips(support)).toContain('Pay must be stated');
    expect(conceptJobsHref(support, 'Part-time support, evenings, pay stated')).toContain(
      'type=part_time',
    );

    const writing = parseConcept('Freelance writing, any hours');
    expect(writing.type).toBe('freelance');
    expect(writing.hours).toBe('any hours');
    expect(writing.field).toBe('writing');
    expect(conceptJobsHref(writing, 'Freelance writing, any hours')).toContain('type=freelance');
  });
});
