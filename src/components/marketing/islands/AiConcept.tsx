import { useState } from 'react';
import { conceptChips, conceptJobsHref, parseConcept } from '../../../lib/marketing/concept';

const suggestions = ['Part-time support, evenings, pay stated', 'Freelance writing, any hours'];
const samples = [
  {
    title: 'Support specialist, part-time · Northlight',
    field: 'support',
    type: 'part-time',
    hours: 'evenings',
  },
  {
    title: 'Customer support associate · Orbit Data',
    field: 'support',
    type: 'part-time',
    hours: 'evenings',
  },
  {
    title: 'Freelance copy editor · Kite & Type',
    field: 'writing',
    type: 'freelance',
    hours: 'any hours',
  },
  {
    title: 'Technical writer · Northlight',
    field: 'writing',
    type: 'freelance',
    hours: 'any hours',
  },
  {
    title: 'Data annotator · Orbit Data',
    field: 'data',
    type: 'part-time',
    hours: 'mornings',
  },
  {
    title: 'Data quality reviewer · Northlight',
    field: 'data',
    type: 'part-time',
    hours: 'evenings',
  },
] as const;

export default function AiConcept() {
  const [input, setInput] = useState('');
  const [reply, setReply] = useState('');
  const filters = parseConcept(reply);
  const cards = samples
    .filter(
      (sample) =>
        (!filters.field || sample.field === filters.field) &&
        (!filters.type || sample.type === filters.type) &&
        (!filters.hours || sample.hours === filters.hours || sample.hours === 'any hours'),
    )
    .slice(0, 2);
  function submit(text: string) {
    setInput(text);
    setReply(text.trim());
  }
  return (
    <div className="chat">
      <div className="chat__log" aria-live="polite">
        <p>
          Tell me the work, the hours and the pay you need. I will suggest roles from the vetted
          list.
        </p>
        {reply && (
          <div className="chat__reply" key={reply}>
            <p className="chat__question">{reply}</p>
            <ul className="filter-chips">
              {conceptChips(filters).map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
            {cards.length === 0 ? (
              <p>Nothing on the vetted list matches that yet. Try fewer conditions.</p>
            ) : (
              <>
                {cards.map((sample) => (
                  <article className="sample-card" key={sample.title}>
                    <small>Sample</small>
                    <h3>{sample.title}</h3>
                  </article>
                ))}
                <p>
                  Scripted demo with sample roles. On the real site a person approves every listing
                  first.
                </p>
                <a href={conceptJobsHref(filters, reply)}>See matching roles</a>
              </>
            )}
          </div>
        )}
      </div>
      <div className="chat__chips">
        {suggestions.map((text) => (
          <button className="chat__chip" type="button" key={text} onClick={() => submit(text)}>
            {text}
          </button>
        ))}
      </div>
      <form
        action="/jobs"
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
      >
        <label className="sr-only" htmlFor="concept-q">
          Describe the role you want
        </label>
        <input
          id="concept-q"
          name="q"
          placeholder="Describe the role you want"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          required
          maxLength={120}
        />
        <button type="submit" className="btn btn--primary">
          Get my shortlist
        </button>
      </form>
    </div>
  );
}
