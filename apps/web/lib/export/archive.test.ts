import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildArchive, EXPORT_FORMAT, exportFilename } from './archive';

const AT = new Date('2026-11-29T15:00:00Z');
const tables = {
  profiles: [{ id: 'u', first_name: 'Alex', timezone: 'Europe/Paris' }],
  running_sessions: [{ id: 'r', distance_m: 10_840, duration_s: 4770 }],
  fitness_tests: [],
};

describe('the export’s ZIP (P4-09, D92)', () => {
  it('holds export.json with every table in database units, and one CSV per table', () => {
    const files = unzipSync(buildArchive(tables, AT));
    expect(Object.keys(files).sort()).toEqual([
      'export.json',
      'fitness_tests.csv',
      'profiles.csv',
      'running_sessions.csv',
    ]);
    expect(JSON.parse(strFromU8(files['export.json']!))).toEqual({
      format: EXPORT_FORMAT,
      exported_at: '2026-11-29T15:00:00.000Z',
      tables,
    });
    expect(strFromU8(files['running_sessions.csv']!)).toBe(
      'id,distance_m,duration_s\r\nr,10840,4770\r\n',
    );
    expect(strFromU8(files['fitness_tests.csv']!)).toBe('');
  });

  it('the same data at the same time gives the same bytes', () => {
    expect(buildArchive(tables, AT)).toEqual(buildArchive(tables, AT));
  });

  it('D92: the file is named getfit-export-YYYY-MM-DD.zip', () => {
    expect(exportFilename('2026-11-29')).toBe('getfit-export-2026-11-29.zip');
  });
});
