import { beforeEach, describe, expect, it } from 'vitest';
import {
  addLocalDays,
  daysUntilLocalDate,
  getLocalWeekStart,
  parseLocalDateKey,
  toLocalDateKey
} from '../src/engine/dates.js';
import { createBlankState, createDemoState, SCHEMA_VERSION } from '../src/state/defaults.js';
import {
  STORAGE_KEY,
  exportStateJson,
  importStateJson,
  loadState,
  resetToBlank,
  resetToDemo,
  saveState,
  validateAndNormalizeState
} from '../src/state/storage.js';

function assertZeroAuthorPii(obj) {
  const serialized = JSON.stringify(obj);
  const piiPatterns = [
    new RegExp(['j', 'o', 'a', 'q', 'u', '[ií]', 'n'].join(''), 'i'),
    new RegExp(['h', 'e', 'n', 'r', '[ií]', 'q', 'u', 'e', 'z'].join(''), 'i'),
    new RegExp(['\\b', 'u', 'r', 'p', '\\b'].join(''), 'i'),
    new RegExp(['u', 'r', 'p', '\\.', 'e', 'd', 'u', '\\.', 'p', 'e'].join(''), 'i'),
    new RegExp(['c', 'a', 's', 'a', 's', '\\s+', 'q', 'u', 'i', 's', 'p', 'e'].join(''), 'i'),
    new RegExp(['r', 'o', 's', 'a', 's', '\\s+', 'l', 'o', 'p', 'e', 'z'].join(''), 'i'),
    new RegExp(['m', 'o', 'n', 't', 'e', 'n', 'e', 'g', 'r', 'o', '\\s+', 'g', 'a', 'r', 'c', '[ií]', 'a'].join(''), 'i'),
    new RegExp(['\\b', 'd', '-', '2', '0', '8', '\\b'].join(''), 'i'),
    new RegExp(['\\b', 'd', '-', '3', '1', '2', '\\b'].join(''), 'i'),
    new RegExp(['\\b', '3', '4', '-', '3', '0', '2', '\\b'].join(''), 'i')
  ];
  for (const re of piiPatterns) {
    expect(serialized).not.toMatch(re);
  }
}

describe('dates — local-timezone calendar utilities', () => {
  it('formats local dates without shifting late-evening local timestamps near UTC midnight', () => {
    const lateEvening = new Date(2026, 9, 15, 23, 45, 0); // Oct 15, 2026 23:45 local time
    expect(toLocalDateKey(lateEvening)).toBe('2026-10-15');

    const earlyMorning = new Date(2026, 9, 15, 0, 5, 0); // Oct 15, 2026 00:05 local time
    expect(toLocalDateKey(earlyMorning)).toBe('2026-10-15');
  });

  it('parses valid YYYY-MM-DD keys at local midnight and rejects invalid calendar dates', () => {
    const parsed = parseLocalDateKey('2026-03-09');
    expect(parsed).not.toBeNull();
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(2);
    expect(parsed.getDate()).toBe(9);
    expect(parsed.getHours()).toBe(0);

    expect(parseLocalDateKey('2026-02-30')).toBeNull();
    expect(parseLocalDateKey('2026-13-01')).toBeNull();
    expect(parseLocalDateKey('invalid')).toBeNull();
  });

  it('adds local days, finds Monday week start, and computes signed daysUntilLocalDate', () => {
    const base = new Date(2026, 5, 10, 22, 30, 0); // Wednesday Jun 10, 2026 22:30 local
    expect(toLocalDateKey(addLocalDays(base, 5))).toBe('2026-06-15');
    expect(toLocalDateKey(addLocalDays(base, -10))).toBe('2026-05-31');

    const weekStart = getLocalWeekStart(base);
    expect(toLocalDateKey(weekStart)).toBe('2026-06-08'); // Monday
    expect(weekStart.getDay()).toBe(1);

    // Sunday edge case -> still previous Monday
    const sunday = new Date(2026, 5, 14, 23, 59, 0);
    expect(toLocalDateKey(getLocalWeekStart(sunday))).toBe('2026-06-08');

    expect(daysUntilLocalDate('2026-06-15', base)).toBe(5);
    expect(daysUntilLocalDate('2026-06-10', base)).toBe(0);
    expect(daysUntilLocalDate('2026-06-08', base)).toBe(-2);
    expect(daysUntilLocalDate('not-a-date', base)).toBeNull();
  });
});

describe('defaults — zero author/URP PII', () => {
  it('createDemoState and createBlankState have schemaVersion 1 and zero author/URP PII', () => {
    const ref = new Date(2026, 8, 1, 21, 0, 0);
    const demo = createDemoState(ref);
    const blank = createBlankState();

    expect(demo.schemaVersion).toBe(SCHEMA_VERSION);
    expect(blank.schemaVersion).toBe(SCHEMA_VERSION);
    expect(demo.courses.length).toBeGreaterThan(0);
    expect(blank.courses).toEqual([]);

    assertZeroAuthorPii(demo);
    assertZeroAuthorPii(blank);
  });
});

describe('storage — localStorage persistence, export/import & resets', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips state via saveState/loadState while preserving null vs 0 evaluation scores', () => {
    const state = createBlankState();
    state.profile.studentName = 'Alex Rivera';
    state.profile.currencySymbol = '€';
    state.courses.push({
      id: 'c-custom-1',
      code: 'ECON-201',
      name: 'Microeconomía',
      credits: 4,
      color: '#d4af37',
      icon: '📊',
      professor: 'Prof. García',
      room: 'A-202',
      formulaMode: 'custom',
      customFormula: '(PC1 * 0.5) + (FIN * 0.5)',
      evaluations: [
        { id: 'ev-1', code: 'PC1', label: 'Práctica 1', weight: 50, score: 0 },
        { id: 'ev-2', code: 'FIN', label: 'Final', weight: 50, score: null }
      ],
      schedule: [{ id: 's-1', day: 'Lunes', startTime: '09:00', endTime: '11:00', type: 'Teoría', room: 'A-202' }]
    });

    expect(saveState(state)).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeTruthy();

    const loaded = loadState();
    expect(loaded.profile.studentName).toBe('Alex Rivera');
    expect(loaded.profile.currencySymbol).toBe('€');
    expect(loaded.courses).toHaveLength(1);
    expect(loaded.courses[0].evaluations[0].score).toBe(0);
    expect(loaded.courses[0].evaluations[1].score).toBeNull();
  });

  it('initializes demo state when localStorage is empty or corrupted', () => {
    const initial = loadState();
    expect(initial.courses.length).toBeGreaterThan(0);

    localStorage.setItem(STORAGE_KEY, '{corrupted-json');
    const recovered = loadState();
    expect(recovered.courses.length).toBeGreaterThan(0);
    assertZeroAuthorPii(recovered);
  });

  it('exports valid JSON and strips dangerous XSS resource URLs on import', () => {
    const demo = createDemoState();
    demo.resources.push(
      {
        id: 'bad-1',
        title: 'XSS JS',
        description: 'bad',
        url: 'javascript:alert(1)',
        accent: '#fff'
      },
      {
        id: 'bad-2',
        title: 'XSS Data',
        description: 'bad',
        url: 'data:text/html,<script>alert(1)</script>',
        accent: '#fff'
      },
      {
        id: 'good-1',
        title: 'Valid Doc',
        description: 'ok',
        url: 'https://developer.mozilla.org/',
        accent: '#fff'
      }
    );

    const json = exportStateJson(demo);
    // exportStateJson itself already normalizes & strips unsafe URLs
    const parsedExport = JSON.parse(json);
    expect(parsedExport.resources.some((r) => r.title === 'XSS JS')).toBe(false);
    expect(parsedExport.resources.some((r) => r.title === 'Valid Doc')).toBe(true);

    // Also verify importStateJson directly strips raw injected unsafe URLs
    const rawInjected = JSON.stringify({
      schemaVersion: 1,
      profile: { studentName: 'Buyer' },
      courses: [],
      tasks: [{ id: 1, text: 'Orphan task', courseId: 'nonexistent', priority: 'alta', completed: false }],
      resources: [
        { id: 'r1', title: 'Bad Link', url: 'javascript:alert(document.cookie)' },
        { id: 'r2', title: 'Good Link', url: 'https://example.org/docs' }
      ]
    });

    const imported = importStateJson(rawInjected);
    expect(imported.ok).toBe(true);
    expect(imported.state.profile.studentName).toBe('Buyer');
    expect(imported.state.tasks[0].courseId).toBe('general');
    expect(imported.state.resources).toHaveLength(1);
    expect(imported.state.resources[0].url).toBe('https://example.org/docs');
  });

  it('rejects empty, invalid, or unrecognized JSON backups without overwriting existing state', () => {
    const existing = resetToBlank();
    existing.profile.studentName = 'Keep Me';
    saveState(existing);

    expect(importStateJson('').ok).toBe(false);
    expect(importStateJson('{bad json').ok).toBe(false);
    expect(importStateJson('[1, 2, 3]').ok).toBe(false);
    expect(importStateJson('{"unrelated": true}').ok).toBe(false);

    const after = loadState();
    expect(after.profile.studentName).toBe('Keep Me');
  });

  it('resetToDemo and resetToBlank update persisted state cleanly', () => {
    const blank = resetToBlank();
    expect(blank.courses).toEqual([]);
    expect(loadState().courses).toEqual([]);

    const demo = resetToDemo(new Date(2026, 4, 10, 12, 0, 0));
    expect(demo.courses.length).toBeGreaterThan(0);
    expect(loadState().courses.length).toBe(demo.courses.length);
    assertZeroAuthorPii(demo);
  });

  it('validateAndNormalizeState falls back gracefully on non-object inputs', () => {
    expect(validateAndNormalizeState(null).courses).toEqual([]);
    expect(validateAndNormalizeState([]).courses).toEqual([]);
  });
});
