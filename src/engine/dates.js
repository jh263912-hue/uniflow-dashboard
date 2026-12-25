/**
 * Local-timezone calendar date utilities.
 * Never uses UTC-based `toISOString().split('T')[0]` for local calendar keys.
 */

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function resolveToLocalDate(input) {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : new Date(input.getTime());
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (DATE_KEY_RE.test(trimmed)) {
      return parseLocalDateKey(trimmed);
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    const parsed = new Date(input);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/**
 * Formats a Date (or date string) as a local calendar key `YYYY-MM-DD`.
 * @param {Date|string|number} [date=new Date()]
 * @returns {string}
 */
export function toLocalDateKey(date = new Date()) {
  const resolved = resolveToLocalDate(date);
  if (!resolved) return '';
  const year = resolved.getFullYear();
  const month = String(resolved.getMonth() + 1).padStart(2, '0');
  const day = String(resolved.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a `YYYY-MM-DD` string into a Date at local midnight (00:00:00.000).
 * Returns null if the string is invalid or represents a non-existent calendar date.
 * @param {string} key
 * @returns {Date|null}
 */
export function parseLocalDateKey(key) {
  if (typeof key !== 'string') return null;
  const match = DATE_KEY_RE.exec(key.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

/**
 * Returns a new Date shifted by `days` local calendar days.
 * @param {Date|string|number} date
 * @param {number} days
 * @returns {Date}
 */
export function addLocalDays(date, days) {
  const resolved = resolveToLocalDate(date) || new Date();
  const shifted = new Date(
    resolved.getFullYear(),
    resolved.getMonth(),
    resolved.getDate(),
    resolved.getHours(),
    resolved.getMinutes(),
    resolved.getSeconds(),
    resolved.getMilliseconds()
  );
  shifted.setDate(shifted.getDate() + Math.trunc(Number(days) || 0));
  return shifted;
}

/**
 * Returns local midnight Date of Monday for the week containing `date`.
 * @param {Date|string|number} [date=new Date()]
 * @returns {Date}
 */
export function getLocalWeekStart(date = new Date()) {
  const resolved = resolveToLocalDate(date) || new Date();
  const localMidnight = new Date(
    resolved.getFullYear(),
    resolved.getMonth(),
    resolved.getDate(),
    0,
    0,
    0,
    0
  );
  const mondayOffset = (localMidnight.getDay() + 6) % 7;
  localMidnight.setDate(localMidnight.getDate() - mondayOffset);
  return localMidnight;
}

/**
 * Formats a Date or `YYYY-MM-DD` key into a localized short date string (e.g., "14 oct").
 * @param {Date|string|number} dateOrKey
 * @param {string} [locale='es-ES']
 * @returns {string}
 */
export function formatLocalShortDate(dateOrKey, locale = 'es-ES') {
  const resolved = resolveToLocalDate(dateOrKey);
  if (!resolved) return '';
  return resolved.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short'
  });
}

/**
 * Computes signed calendar-day difference between `targetKey` and `fromDate` in local time.
 * Positive if `targetKey` is in the future, 0 if same local day, negative if in the past.
 * Returns null if `targetKey` cannot be parsed.
 * @param {string|Date} targetKey
 * @param {Date|string|number} [fromDate=new Date()]
 * @returns {number|null}
 */
export function daysUntilLocalDate(targetKey, fromDate = new Date()) {
  const target = resolveToLocalDate(targetKey);
  const from = resolveToLocalDate(fromDate) || new Date();
  if (!target) return null;

  const targetUtcDay = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const fromUtcDay = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((targetUtcDay - fromUtcDay) / 86400000);
}
