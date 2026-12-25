import { parseLocalDateKey, toLocalDateKey } from '../engine/dates.js';
import { sanitizeUrl } from '../engine/sanitize.js';
import {
  SCHEMA_VERSION,
  createBlankState,
  createDefaultFinanceCategories,
  createDefaultProfile,
  createDefaultStudySettings,
  createDemoState
} from './defaults.js';

export const STORAGE_KEY = 'unidash_v1_state';

const VALID_DAYS = new Set([
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo'
]);

const VALID_PRIORITIES = new Set(['alta', 'media', 'baja']);
const VALID_STUDY_MODES = new Set(['pomodoro', 'deepwork', 'stopwatch', 'manual']);
const VALID_EVENT_CATEGORIES = new Set(['personal', 'academic']);
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function safeStr(value, fallback = '', maxLen = 300) {
  if (typeof value !== 'string') {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    return fallback;
  }
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function safePositiveNumber(value, fallback, min = 0, max = 1000000) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return fallback;
  return num;
}

function normalizeDateKey(value, fallback = '') {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const parsed = parseLocalDateKey(trimmed);
    if (parsed) return toLocalDateKey(parsed);
  }
  const key = toLocalDateKey(value);
  return key || fallback;
}

function normalizeTimestamp(value, fallback) {
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return `${trimmed}T12:00:00`;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return trimmed;
    }
  }
  return fallback;
}

function normalizeProfile(rawProfile) {
  const defaults = createDefaultProfile();
  const src = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};

  const gradeScaleMax = safePositiveNumber(src.gradeScaleMax, defaults.gradeScaleMax, 1, 1000);
  const passingGrade = Math.min(
    gradeScaleMax,
    safePositiveNumber(src.passingGrade, Math.min(gradeScaleMax, defaults.passingGrade), 0, gradeScaleMax)
  );
  const gpaGoal = Math.min(
    gradeScaleMax,
    safePositiveNumber(src.gpaGoal, Math.min(gradeScaleMax, defaults.gpaGoal), 0, gradeScaleMax)
  );

  return {
    brandPrefix: safeStr(src.brandPrefix, defaults.brandPrefix, 40),
    brandSuffix: safeStr(src.brandSuffix, defaults.brandSuffix, 40),
    studentName: safeStr(src.studentName, defaults.studentName, 80),
    institution: safeStr(src.institution, defaults.institution, 100),
    career: safeStr(src.career, defaults.career, 100),
    termLabel: safeStr(src.termLabel, defaults.termLabel, 60),
    currencySymbol: safeStr(src.currencySymbol, defaults.currencySymbol, 8),
    gradeScaleMax,
    passingGrade,
    gpaGoal
  };
}

function normalizeCourse(rawCourse, index) {
  if (!rawCourse || typeof rawCourse !== 'object') return null;

  const id = safeStr(rawCourse.id, `c-${index + 1}`, 64);
  const code = safeStr(rawCourse.code, `CUR-${index + 1}`, 24);
  const name = safeStr(rawCourse.name, `Curso ${index + 1}`, 120);
  const credits = safePositiveNumber(rawCourse.credits, 3, 0, 50);
  const color = safeStr(rawCourse.color, '#d4af37', 32);
  const icon = safeStr(rawCourse.icon, '📚', 16);
  const professor = safeStr(rawCourse.professor, 'Docente por asignar', 100);
  const room = safeStr(rawCourse.room, 'Por definir', 60);
  const formulaMode = rawCourse.formulaMode === 'custom' ? 'custom' : 'weighted';
  const customFormula = typeof rawCourse.customFormula === 'string' ? rawCourse.customFormula.trim() : '';

  const rawEvals = Array.isArray(rawCourse.evaluations) ? rawCourse.evaluations : [];
  const evaluations = rawEvals
    .filter((ev) => ev && typeof ev === 'object')
    .map((ev, evIdx) => {
      const hasNumericScore =
        ev.score !== null &&
        ev.score !== undefined &&
        ev.score !== '' &&
        Number.isFinite(Number(ev.score));

      return {
        id: safeStr(ev.id, `${id}-ev-${evIdx + 1}`, 64),
        code: safeStr(ev.code, `EV${evIdx + 1}`, 24).replace(/[^A-Za-z0-9_]/g, '') || `EV${evIdx + 1}`,
        label: safeStr(ev.label, `Evaluación ${evIdx + 1}`, 80),
        weight: safePositiveNumber(ev.weight, 0, 0, 1000),
        score: hasNumericScore ? Number(ev.score) : null
      };
    });

  const rawSchedule = Array.isArray(rawCourse.schedule) ? rawCourse.schedule : [];
  const schedule = rawSchedule
    .filter((slot) => slot && typeof slot === 'object')
    .map((slot, sIdx) => {
      const day = VALID_DAYS.has(slot.day) ? slot.day : 'Lunes';
      const startTime = TIME_RE.test(String(slot.startTime || '').trim())
        ? String(slot.startTime).trim()
        : '08:00';
      const endTime = TIME_RE.test(String(slot.endTime || '').trim())
        ? String(slot.endTime).trim()
        : '10:00';
      return {
        id: safeStr(slot.id, `${id}-sch-${sIdx + 1}`, 64),
        day,
        startTime,
        endTime,
        type: safeStr(slot.type, 'Teoría', 40),
        room: safeStr(slot.room, room, 60)
      };
    });

  return {
    id,
    code,
    name,
    credits,
    color,
    icon,
    professor,
    room,
    formulaMode,
    customFormula,
    evaluations,
    schedule
  };
}

/**
 * Validates and normalizes any raw state object into a safe `schemaVersion: 1` state.
 * Preserves `null` vs `0` evaluation scores and sanitizes all resource URLs.
 * @param {unknown} raw
 * @returns {object}
 */
export function validateAndNormalizeState(raw) {
  const base = createBlankState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const nowFallback = `${toLocalDateKey(new Date())}T12:00:00`;
  const profile = normalizeProfile(raw.profile);

  const milestones = Array.isArray(raw.milestones)
    ? raw.milestones
        .filter((m) => m && typeof m === 'object')
        .map((m, idx) => {
          const date = normalizeDateKey(m.date);
          const title = safeStr(m.title, '', 120);
          if (!date || !title) return null;
          return {
            id: safeStr(m.id, `ms-${idx + 1}`, 64),
            title,
            date
          };
        })
        .filter(Boolean)
    : [];

  const rawCourses = Array.isArray(raw.courses) ? raw.courses : [];
  const courses = rawCourses.map(normalizeCourse).filter(Boolean);
  const courseIdSet = new Set(courses.map((c) => c.id));
  const courseNameById = new Map(courses.map((c) => [c.id, c.name]));

  const rawTasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  const tasks = rawTasks
    .filter((t) => t && typeof t === 'object')
    .map((t, idx) => {
      const text = safeStr(t.text, '', 240);
      if (!text) return null;
      const priority = VALID_PRIORITIES.has(t.priority) ? t.priority : 'media';
      const rawCourseId = safeStr(t.courseId, 'general', 64);
      const courseId = rawCourseId === 'general' || courseIdSet.has(rawCourseId) ? rawCourseId : 'general';
      return {
        id: t.id !== undefined && t.id !== null ? t.id : idx + 1,
        text,
        priority,
        courseId,
        dueDate: normalizeTimestamp(t.dueDate, nowFallback),
        completed: Boolean(t.completed)
      };
    })
    .filter(Boolean);

  const rawEvents = Array.isArray(raw.calendarEvents) ? raw.calendarEvents : [];
  const calendarEvents = rawEvents
    .filter((ev) => ev && typeof ev === 'object')
    .map((ev, idx) => {
      const date = normalizeDateKey(ev.date);
      const title = safeStr(ev.title, '', 140);
      if (!date || !title) return null;
      return {
        id: safeStr(ev.id, `ce-${idx + 1}`, 64),
        date,
        title,
        color: safeStr(ev.color, '#d4af37', 32),
        category: VALID_EVENT_CATEGORIES.has(ev.category) ? ev.category : 'personal'
      };
    })
    .filter(Boolean);

  const rawFinances = raw.finances && typeof raw.finances === 'object' ? raw.finances : {};
  const rawCats = Array.isArray(rawFinances.categories) ? rawFinances.categories : [];
  const uniqueCats = Array.from(
    new Set(rawCats.map((c) => safeStr(c, '', 48)).filter(Boolean))
  );
  const categories = uniqueCats.length > 0 ? uniqueCats : createDefaultFinanceCategories();

  const rawTx = Array.isArray(rawFinances.transactions) ? rawFinances.transactions : [];
  const transactions = rawTx
    .filter((tx) => tx && typeof tx === 'object')
    .map((tx, idx) => {
      const type = tx.type === 'ingreso' ? 'ingreso' : 'gasto';
      const concept = safeStr(tx.concept, type === 'ingreso' ? 'Ingreso' : 'Gasto', 140);
      const amount = safePositiveNumber(tx.amount, 0, 0, 1000000000);
      const category =
        type === 'ingreso'
          ? 'Ingreso'
          : safeStr(tx.category, categories[0] || 'Otros', 48);
      return {
        id: tx.id !== undefined && tx.id !== null ? tx.id : idx + 1,
        type,
        concept,
        amount,
        category,
        date: normalizeTimestamp(tx.date, nowFallback)
      };
    });

  const rawStudy = raw.study && typeof raw.study === 'object' ? raw.study : {};
  const defStudySettings = createDefaultStudySettings();
  const rawSettings = rawStudy.settings && typeof rawStudy.settings === 'object' ? rawStudy.settings : {};
  const studySettings = {
    dailyGoalHours: safePositiveNumber(rawSettings.dailyGoalHours, defStudySettings.dailyGoalHours, 0.5, 24),
    pomodoroWork: safePositiveNumber(rawSettings.pomodoroWork, defStudySettings.pomodoroWork, 1, 180),
    pomodoroBreak: safePositiveNumber(rawSettings.pomodoroBreak, defStudySettings.pomodoroBreak, 1, 60),
    pomodoroLongBreak: safePositiveNumber(rawSettings.pomodoroLongBreak, defStudySettings.pomodoroLongBreak, 1, 90),
    deepWork: safePositiveNumber(rawSettings.deepWork, defStudySettings.deepWork, 5, 240),
    deepBreak: safePositiveNumber(rawSettings.deepBreak, defStudySettings.deepBreak, 1, 60)
  };

  const rawSessions = Array.isArray(rawStudy.sessions) ? rawStudy.sessions : [];
  const sessions = rawSessions
    .filter((s) => s && typeof s === 'object')
    .map((s, idx) => {
      const rawCourseId = safeStr(s.courseId, 'general', 64);
      const validCourse = courseIdSet.has(rawCourseId);
      const courseId = validCourse ? rawCourseId : 'general';
      const courseName = validCourse
        ? courseNameById.get(courseId) || safeStr(s.courseName, 'General', 120)
        : safeStr(s.courseName, 'General', 120);
      return {
        id: s.id !== undefined && s.id !== null ? s.id : idx + 1,
        courseId,
        courseName,
        taskText: safeStr(s.taskText, 'Sesión de estudio', 200),
        taskId: s.taskId !== undefined ? s.taskId : null,
        durationMinutes: safePositiveNumber(s.durationMinutes, 25, 1, 1440),
        date: normalizeTimestamp(s.date, nowFallback),
        mode: VALID_STUDY_MODES.has(s.mode) ? s.mode : 'pomodoro',
        notes: typeof s.notes === 'string' ? s.notes.slice(0, 1000) : ''
      };
    });

  const rawResources = Array.isArray(raw.resources) ? raw.resources : [];
  const resources = rawResources
    .filter((r) => r && typeof r === 'object')
    .map((r, idx) => {
      const title = safeStr(r.title, '', 100);
      const safeUrl = sanitizeUrl(r.url);
      if (!title || !safeUrl) return null;
      return {
        id: safeStr(r.id, `res-${idx + 1}`, 64),
        title,
        description: safeStr(r.description, '', 240),
        url: safeUrl,
        accent: safeStr(r.accent, '#d4af37', 32)
      };
    })
    .filter(Boolean);

  return {
    schemaVersion: SCHEMA_VERSION,
    onboardingDismissed: Boolean(raw.onboardingDismissed),
    profile,
    milestones,
    courses,
    tasks,
    calendarEvents,
    finances: {
      categories,
      transactions
    },
    study: {
      settings: studySettings,
      sessions
    },
    resources
  };
}

function getStorageSafe() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Persists normalized state to `localStorage`.
 * @param {object} state
 * @returns {boolean}
 */
export function saveState(state) {
  const storage = getStorageSafe();
  const normalized = validateAndNormalizeState(state);
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads state from `localStorage`, or initializes demo state if none exists.
 * @returns {object}
 */
export function loadState() {
  const storage = getStorageSafe();
  if (!storage) {
    return createDemoState();
  }
  try {
    const rawJson = storage.getItem(STORAGE_KEY);
    if (!rawJson) {
      const demo = createDemoState();
      saveState(demo);
      return demo;
    }
    const parsed = JSON.parse(rawJson);
    return validateAndNormalizeState(parsed);
  } catch {
    const demo = createDemoState();
    saveState(demo);
    return demo;
  }
}

/**
 * Exports normalized state as pretty-printed JSON string.
 * @param {object} state
 * @returns {string}
 */
export function exportStateJson(state) {
  const normalized = validateAndNormalizeState(state);
  return JSON.stringify(normalized, null, 2);
}

/**
 * Parses, validates, sanitizes, and normalizes an imported JSON backup string.
 * Returns `{ ok: true, state }` or `{ ok: false, error }`.
 * @param {string} jsonString
 * @returns {{ ok: boolean, state?: object, error?: string }}
 */
export function importStateJson(jsonString) {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return { ok: false, error: 'El archivo de respaldo está vacío.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { ok: false, error: 'El archivo no contiene un JSON válido.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Formato de respaldo inválido: se esperaba un objeto JSON.' };
  }

  const expectedKeys = [
    'schemaVersion',
    'profile',
    'courses',
    'tasks',
    'finances',
    'study',
    'resources',
    'milestones',
    'calendarEvents'
  ];
  const hasRecognizedKey = expectedKeys.some((k) => Object.prototype.hasOwnProperty.call(parsed, k));
  if (!hasRecognizedKey) {
    return { ok: false, error: 'El JSON no corresponde a un respaldo de UniFlow Dashboard.' };
  }

  const normalized = validateAndNormalizeState(parsed);
  saveState(normalized);
  return { ok: true, state: normalized };
}

/**
 * Resets persisted state to neutral demo preset.
 * @param {Date} [referenceDate=new Date()]
 * @returns {object}
 */
export function resetToDemo(referenceDate = new Date()) {
  const demo = createDemoState(referenceDate);
  saveState(demo);
  return demo;
}

/**
 * Resets persisted state to a clean blank slate.
 * @returns {object}
 */
export function resetToBlank() {
  const blank = createBlankState();
  saveState(blank);
  return blank;
}
