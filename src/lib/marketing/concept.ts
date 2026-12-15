export interface ConceptFilters {
  type: 'part-time' | 'freelance' | null;
  hours: 'evenings' | 'mornings' | 'any hours' | null;
  field: 'support' | 'writing' | 'data' | null;
  payStated: boolean;
}

const JOBS_TYPE: Record<NonNullable<ConceptFilters['type']>, string> = {
  'part-time': 'part_time',
  freelance: 'freelance',
};

export function parseConcept(text: string): ConceptFilters {
  const low = text.toLowerCase();
  const type = /freelanc/.test(low) ? 'freelance' : /part.?time/.test(low) ? 'part-time' : null;
  const hours = /evening/.test(low)
    ? 'evenings'
    : /morning/.test(low)
      ? 'mornings'
      : /any/.test(low)
        ? 'any hours'
        : null;
  const field = /support|customer/.test(low)
    ? 'support'
    : /writ|edit|copy/.test(low)
      ? 'writing'
      : /data|annot/.test(low)
        ? 'data'
        : null;
  return { type, hours, field, payStated: /pay/.test(low) };
}

export function conceptChips(filters: ConceptFilters): string[] {
  const chips = [
    filters.type ? `Type: ${filters.type}` : null,
    filters.hours ? `Hours: ${filters.hours}` : null,
    filters.field ? `Field: ${filters.field}` : null,
    filters.payStated ? 'Pay must be stated' : null,
  ].filter((chip): chip is string => chip !== null);
  return chips.length > 0 ? chips : ['Any remote role'];
}

export function conceptJobsHref(filters: ConceptFilters, query: string): string {
  const params = new URLSearchParams();
  const q =
    filters.field ?? (filters.type || filters.hours || filters.payStated ? '' : query.trim());
  if (q) params.set('q', q);
  if (filters.type) params.set('type', JOBS_TYPE[filters.type]);
  if (filters.payStated) params.set('pay_stated', '1');
  const search = params.toString();
  return search ? `/jobs?${search}` : '/jobs';
}
