import { useState } from 'react';
import { conceptChips, conceptJobsHref, parseConcept } from '../../../lib/marketing/concept';

const suggestions = ['Part-time support, evenings, pay stated', 'Freelance writing, any hours'];
const samples = {
  support: ['Part-time support specialist · Northlight', 'Customer support associate · Orbit Data'],
  writing: ['Freelance copy editor · Kite & Type', 'Technical writer · Northlight'],
  data: ['Data annotator · Orbit Data', 'Data quality reviewer · Northlight'],
};

export default function AiConcept() {
  const [input, setInput] = useState('');
  const [reply, setReply] = useState('');
  const filters = parseConcept(reply);
  const cards = samples[filters.field ?? (filters.type === 'freelance' ? 'writing' : 'support')];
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
            {cards.map((title) => (
              <article className="sample-card" key={title}>
                <small>Sample</small>
                <h3>{title}</h3>
              </article>
            ))}
            <p>
              Scripted demo with sample roles. On the real site a person approves every listing
              first.
            </p>
            <a href={conceptJobsHref(filters, reply)}>See matching roles</a>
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
