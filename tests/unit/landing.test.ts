import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { QueryableDb } from '../../src/db/clients';
import { getLandingMetrics, listHoursRoles } from '../../src/db/public';
import { loadLandingSnapshot } from '../../src/lib/landing/snapshot';
import { createMigratedTestDb } from '../db/pglite-helper';

describe('Landing snapshot & public metrics', () => {
  let pg: PGlite;
  let db: QueryableDb;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;
    db = setup.db as unknown as QueryableDb;
  });

  afterAll(async () => {
    await pg.close();
  });

  beforeEach(async () => {
    await pg.exec('TRUNCATE TABLE jobs, sources, companies, categories CASCADE');
  });

  it('loads real metrics and roles from preview sample store when DATABASE_URL_PUBLIC is absent', async () => {
    const snap = await loadLandingSnapshot({
      WORKER_ENV: 'preview',
      DATABASE_URL_PUBLIC: '',
    });

    expect(snap.isPreviewSampleFallback).toBe(true);
    expect(snap.totalLiveRoles).toBeGreaterThanOrEqual(6);
    expect(snap.latestRoles).toHaveLength(6);
    expect(snap.hoursRoles.length).toBeGreaterThanOrEqual(3);
    expect(snap.payStatedPct).not.toBeNull();
    expect(snap.lastUpdatedAt).not.toBeNull();
  });

  it('returns zero counts and null stats when public_jobs has 0 live roles (no invented stats)', async () => {
    const metrics = await getLandingMetrics(db);
    const hours = await listHoursRoles(db, 4);

    expect(metrics.totalLiveRoles).toBe(0);
    expect(metrics.payStatedPct).toBeNull();
    expect(metrics.lastUpdatedAt).toBeNull();
    expect(hours).toEqual([]);
  });

  it('counts only approved live roles and orders timezone-banded roles first', async () => {
    await pg.exec(`
      INSERT INTO categories (id, slug, name, sort_order)
      VALUES ('00000000-0000-4000-8000-000000000010', 'software-engineering', 'Software Engineering', 1);

      INSERT INTO companies (id, slug, name, domain, verification_tier)
      VALUES ('00000000-0000-4000-8000-000000000020', 'northstar', 'Northstar Systems', 'northstar.example', 'A');

      INSERT INTO sources (id, name, kind, company_id, board_token)
      VALUES (
        '00000000-0000-4000-8000-000000000030',
        'Greenhouse',
        'greenhouse_board',
        '00000000-0000-4000-8000-000000000020',
        'northstar'
      );

      INSERT INTO jobs (
        id, source_id, external_id, company_id, category_id, slug, title, summary, work_type,
        location_policy, hours_min, hours_max, tz_min_offset, tz_max_offset,
        pay_min, pay_max, currency, pay_period, apply_url, source_url, status, approved_at
      ) VALUES
      (
        '00000000-0000-4000-8000-000000000101',
        '00000000-0000-4000-8000-000000000030',
        'gh-1',
        '00000000-0000-4000-8000-000000000020',
        '00000000-0000-4000-8000-000000000010',
        'async-systems-engineer',
        'Async Systems Engineer',
        'Async distributed backend role with explicit annual compensation.',
        'full_time',
        'anywhere',
        35, 40, NULL, NULL,
        140000, 170000, 'USD', 'year',
        'https://northstar.example/jobs/1',
        'https://northstar.example/jobs/1',
        'approved',
        now() - interval '1 hour'
      ),
      (
        '00000000-0000-4000-8000-000000000102',
        '00000000-0000-4000-8000-000000000030',
        'gh-2',
        '00000000-0000-4000-8000-000000000020',
        '00000000-0000-4000-8000-000000000010',
        'overlap-platform-engineer',
        'Overlap Platform Engineer',
        'Core platform engineering role aligned with Atlantic timezone overlap.',
        'full_time',
        'timezones',
        40, 40, -300, 60,
        NULL, NULL, NULL, NULL,
        'https://northstar.example/jobs/2',
        'https://northstar.example/jobs/2',
        'approved',
        now() - interval '2 hours'
      ),
      (
        '00000000-0000-4000-8000-000000000103',
        '00000000-0000-4000-8000-000000000030',
        'gh-3',
        '00000000-0000-4000-8000-000000000020',
        '00000000-0000-4000-8000-000000000010',
        'draft-not-counted',
        'Draft Should Not Count',
        'Draft role pending review queue sign-off.',
        'full_time',
        'anywhere',
        40, 40, 0, 120,
        100000, 120000, 'USD', 'year',
        'https://northstar.example/jobs/3',
        'https://northstar.example/jobs/3',
        'review',
        NULL
      );
    `);

    const metrics = await getLandingMetrics(db);
    expect(metrics.totalLiveRoles).toBe(2);
    expect(metrics.payStatedPct).toBe(50);
    expect(metrics.lastUpdatedAt).not.toBeNull();

    const hours = await listHoursRoles(db, 4);
    expect(hours.map((h) => h.slug)).toEqual([
      'overlap-platform-engineer',
      'async-systems-engineer',
    ]);
  });
});
