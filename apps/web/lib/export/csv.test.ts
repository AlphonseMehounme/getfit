import { describe, expect, it } from 'vitest';
import { csvField, toCsv } from './csv';

describe('CSV for the export (P4-09, D92, RFC 4180)', () => {
  it('writes values as stored: numbers, booleans, text; null is empty', () => {
    expect([10_840, 0, true, 'Bois de Vincennes', null, undefined].map(csvField)).toEqual([
      '10840',
      '0',
      'true',
      'Bois de Vincennes',
      '',
      '',
    ]);
  });

  it('quotes a field with a comma, a quote or a line break, doubling its quotes', () => {
    expect(csvField('legs, then arms')).toBe('"legs, then arms"');
    expect(csvField('a "hard" one')).toBe('"a ""hard"" one"');
    expect(csvField('line 1\nline 2')).toBe('"line 1\nline 2"');
    expect(csvField('line 1\r\nline 2')).toBe('"line 1\r\nline 2"');
  });

  it('writes jsonb and arrays as JSON', () => {
    expect(csvField({ exercises: [{ id: 'pull-up', sets: 3 }] })).toBe(
      '"{""exercises"":[{""id"":""pull-up"",""sets"":3}]}"',
    );
    expect(csvField(['bodyweight', 'pull_up_bar'])).toBe('"[""bodyweight"",""pull_up_bar""]"');
  });

  it('OWASP: text a spreadsheet would run as a formula gets a leading quote; numbers never do', () => {
    expect(['=1+1', '+33 6', '-2 reps', '@SUM(A1)', '\tx', '\rx'].map(csvField)).toEqual([
      "'=1+1",
      "'+33 6",
      "'-2 reps",
      "'@SUM(A1)",
      "'\tx",
      `"'\rx"`,
    ]);
    expect(csvField(-5)).toBe('-5');
    expect(csvField('5 - 2')).toBe('5 - 2');
  });

  it('a table: its columns as the header, one CRLF line per row; an empty table is an empty file', () => {
    expect(
      toCsv([
        { id: 'a', distance_m: 10_840, notes: null },
        { id: 'b', distance_m: 5000, notes: 'easy, flat' },
      ]),
    ).toBe('id,distance_m,notes\r\na,10840,\r\nb,5000,"easy, flat"\r\n');
    expect(toCsv([])).toBe('');
  });
});
