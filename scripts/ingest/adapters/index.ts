import type { AdapterDeps, RawPostingInput, SourceRecord } from '../types';
import { fetchPostings as fetchAshby } from './ashby';
import { fetchPostings as fetchGreenhouse } from './greenhouse';
import { fetchPostings as fetchLever } from './lever';
import { fetchPostings as fetchRemoteOk } from './remoteok';
import { fetchPostings as fetchRemotive } from './remotive';

export async function fetchPostingsForSource(
  source: SourceRecord,
  deps: AdapterDeps = {},
): Promise<RawPostingInput[]> {
  switch (source.kind) {
    case 'remotive_api':
      return fetchRemotive(source, deps);
    case 'remoteok_api':
      return fetchRemoteOk(source, deps);
    case 'greenhouse_board':
      return fetchGreenhouse(source, deps);
    case 'lever_board':
      return fetchLever(source, deps);
    case 'ashby_board':
      return fetchAshby(source, deps);
    case 'manual':
      return [];
    default: {
      const _exhaustive: never = source.kind;
      return _exhaustive;
    }
  }
}
