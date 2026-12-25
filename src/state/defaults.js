import { addLocalDays, getLocalWeekStart, toLocalDateKey } from '../engine/dates.js';

export const SCHEMA_VERSION = 1;

export function createDefaultProfile() {
  return {
    brandPrefix: 'UniFlow',
    brandSuffix: 'Dashboard',
    studentName: 'Estudiante',
    institution: 'Mi Universidad',
    career: 'Carrera Universitaria',
    termLabel: 'Ciclo Actual',
    currencySymbol: '$',
    gradeScaleMax: 20,
    passingGrade: 11,
    gpaGoal: 14
  };
}

export function createDefaultStudySettings() {
  return {
    dailyGoalHours: 4,
    pomodoroWork: 25,
    pomodoroBreak: 5,
    pomodoroLongBreak: 15,
    deepWork: 50,
    deepBreak: 10
  };
}

export function createDefaultFinanceCategories() {
  return ['Comida', 'Transporte', 'Materiales', 'Ocio', 'Otros'];
}

/**
 * Creates an empty state ready for a buyer/user starting from scratch.
 * @returns {object}
 */
export function createBlankState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    onboardingDismissed: false,
    profile: createDefaultProfile(),
    milestones: [],
    courses: [],
    tasks: [],
    calendarEvents: [],
    finances: {
      categories: createDefaultFinanceCategories(),
      transactions: []
    },
    study: {
      settings: createDefaultStudySettings(),
      sessions: []
    },
    resources: []
  };
}

/**
 * Creates a neutral, PII-free demo dataset with dates relative to `referenceDate`.
 * @param {Date} [referenceDate=new Date()]
 * @returns {object}
 */
export function createDemoState(referenceDate = new Date()) {
  const ref = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())
    ? referenceDate
    : new Date();

  const weekStart = getLocalWeekStart(ref);
  const todayKey = toLocalDateKey(ref);

  const localIsoAt = (dateObj, timeStr = '12:00:00') => `${toLocalDateKey(dateObj)}T${timeStr}`;

  return {
    schemaVersion: SCHEMA_VERSION,
    onboardingDismissed: false,
    profile: createDefaultProfile(),
    milestones: [
      {
        id: 'ms-1',
        title: 'Exámenes Parciales',
        date: toLocalDateKey(addLocalDays(ref, 14))
      },
      {
        id: 'ms-2',
        title: 'Entrega de Proyecto Integrador',
        date: toLocalDateKey(addLocalDays(ref, 35))
      },
      {
        id: 'ms-3',
        title: 'Exámenes Finales',
        date: toLocalDateKey(addLocalDays(ref, 65))
      }
    ],
    courses: [
      {
        id: 'c-1',
        code: 'GEN-101',
        name: 'Economía General',
        credits: 4,
        color: '#d4af37',
        icon: '📈',
        professor: 'Docente por asignar',
        room: 'Aula A-101',
        formulaMode: 'custom',
        customFormula: '(AVG(PC1, PC2) * 0.30) + (PAR * 0.35) + (FIN * 0.35)',
        evaluations: [
          { id: 'ev-101-1', code: 'PC1', label: 'Práctica 1', weight: 15, score: 15 },
          { id: 'ev-101-2', code: 'PC2', label: 'Práctica 2', weight: 15, score: 16 },
          { id: 'ev-101-3', code: 'PAR', label: 'Parcial', weight: 35, score: 14 },
          { id: 'ev-101-4', code: 'FIN', label: 'Final', weight: 35, score: 17 }
        ],
        schedule: [
          { id: 'sch-101-1', day: 'Lunes', startTime: '08:00', endTime: '10:00', type: 'Teoría', room: 'A-101' },
          { id: 'sch-101-2', day: 'Miércoles', startTime: '08:00', endTime: '10:00', type: 'Práctica', room: 'A-101' }
        ]
      },
      {
        id: 'c-2',
        code: 'MAT-102',
        name: 'Cálculo Aplicado',
        credits: 4,
        color: '#10b981',
        icon: '📐',
        professor: 'Docente por asignar',
        room: 'Aula B-204',
        formulaMode: 'custom',
        customFormula: '(DROP_LOWEST(PC1, PC2, PC3) * 0.40) + (PAR * 0.30) + (FIN * 0.30)',
        evaluations: [
          { id: 'ev-102-1', code: 'PC1', label: 'Práctica 1', weight: 15, score: 12 },
          { id: 'ev-102-2', code: 'PC2', label: 'Práctica 2', weight: 15, score: 16 },
          { id: 'ev-102-3', code: 'PC3', label: 'Práctica 3', weight: 10, score: 15 },
          { id: 'ev-102-4', code: 'PAR', label: 'Parcial', weight: 30, score: 14 },
          { id: 'ev-102-5', code: 'FIN', label: 'Final', weight: 30, score: 15 }
        ],
        schedule: [
          { id: 'sch-102-1', day: 'Martes', startTime: '10:00', endTime: '12:00', type: 'Teoría', room: 'B-204' },
          { id: 'sch-102-2', day: 'Jueves', startTime: '10:00', endTime: '12:00', type: 'Práctica', room: 'B-204' }
        ]
      },
      {
        id: 'c-3',
        code: 'CS-103',
        name: 'Programación y Datos',
        credits: 3,
        color: '#3b82f6',
        icon: '💻',
        professor: 'Docente por asignar',
        room: 'Lab L-102',
        formulaMode: 'weighted',
        customFormula: '(LAB1 * 0.25) + (LAB2 * 0.25) + (PROY * 0.50)',
        evaluations: [
          { id: 'ev-103-1', code: 'LAB1', label: 'Laboratorio 1', weight: 25, score: 17 },
          { id: 'ev-103-2', code: 'LAB2', label: 'Laboratorio 2', weight: 25, score: 16 },
          { id: 'ev-103-3', code: 'PROY', label: 'Proyecto Final', weight: 50, score: 18 }
        ],
        schedule: [
          { id: 'sch-103-1', day: 'Miércoles', startTime: '14:00', endTime: '16:00', type: 'Laboratorio', room: 'L-102' }
        ]
      },
      {
        id: 'c-4',
        code: 'COM-104',
        name: 'Comunicación Académica',
        credits: 3,
        color: '#ec4899',
        icon: '📝',
        professor: 'Docente por asignar',
        room: 'Aula C-105',
        formulaMode: 'weighted',
        customFormula: '(ENS * 0.40) + (EXP * 0.30) + (FIN * 0.30)',
        evaluations: [
          { id: 'ev-104-1', code: 'ENS', label: 'Ensayo Crítico', weight: 40, score: null },
          { id: 'ev-104-2', code: 'EXP', label: 'Exposición Oral', weight: 30, score: null },
          { id: 'ev-104-3', code: 'FIN', label: 'Trabajo Final', weight: 30, score: null }
        ],
        schedule: [
          { id: 'sch-104-1', day: 'Viernes', startTime: '09:00', endTime: '11:00', type: 'Taller', room: 'C-105' }
        ]
      }
    ],
    tasks: [
      {
        id: 1,
        text: 'Resolver guía de ejercicios de elasticidad y oferta',
        priority: 'alta',
        courseId: 'c-1',
        dueDate: localIsoAt(addLocalDays(ref, 2), '18:00:00'),
        completed: false
      },
      {
        id: 2,
        text: 'Repasar derivadas parciales para práctica calificada',
        priority: 'media',
        courseId: 'c-2',
        dueDate: localIsoAt(addLocalDays(ref, 4), '20:00:00'),
        completed: false
      },
      {
        id: 3,
        text: 'Documentar módulo de análisis de datos en CSV',
        priority: 'baja',
        courseId: 'c-3',
        dueDate: localIsoAt(addLocalDays(ref, 6), '22:00:00'),
        completed: false
      }
    ],
    calendarEvents: [
      {
        id: 'ce-1',
        date: todayKey,
        title: 'Revisión de metas semanales',
        color: '#d4af37',
        category: 'personal'
      },
      {
        id: 'ce-2',
        date: toLocalDateKey(addLocalDays(ref, 5)),
        title: 'Taller de Cálculo Aplicado',
        color: '#10b981',
        category: 'academic'
      },
      {
        id: 'ce-3',
        date: toLocalDateKey(addLocalDays(ref, 14)),
        title: 'Inicio de Exámenes Parciales',
        color: '#ef4444',
        category: 'academic'
      }
    ],
    finances: {
      categories: createDefaultFinanceCategories(),
      transactions: [
        {
          id: 1,
          type: 'ingreso',
          concept: 'Presupuesto Mensual',
          amount: 450,
          category: 'Ingreso',
          date: localIsoAt(addLocalDays(ref, -4), '09:00:00')
        },
        {
          id: 2,
          type: 'gasto',
          concept: 'Almuerzo universitario',
          amount: 18,
          category: 'Comida',
          date: localIsoAt(addLocalDays(ref, -2), '13:15:00')
        },
        {
          id: 3,
          type: 'gasto',
          concept: 'Cuadernos y copias de estudio',
          amount: 24,
          category: 'Materiales',
          date: localIsoAt(addLocalDays(ref, -1), '16:30:00')
        },
        {
          id: 4,
          type: 'gasto',
          concept: 'Movilidad semanal',
          amount: 15,
          category: 'Transporte',
          date: localIsoAt(ref, '08:30:00')
        }
      ]
    },
    study: {
      settings: createDefaultStudySettings(),
      sessions: [
        {
          id: 101,
          courseId: 'c-1',
          courseName: 'Economía General',
          taskText: 'Lectura de oferta, demanda y equilibrio',
          taskId: 1,
          durationMinutes: 50,
          date: localIsoAt(weekStart, '10:00:00'),
          mode: 'deepwork',
          notes: 'Resumen de gráficos comparativos'
        },
        {
          id: 102,
          courseId: 'c-2',
          courseName: 'Cálculo Aplicado',
          taskText: 'Práctica de optimización multivariable',
          taskId: 2,
          durationMinutes: 45,
          date: localIsoAt(addLocalDays(weekStart, 1), '15:00:00'),
          mode: 'pomodoro',
          notes: 'Ejercicios 1 al 8 resueltos'
        },
        {
          id: 103,
          courseId: 'c-3',
          courseName: 'Programación y Datos',
          taskText: 'Estructuras de datos y pruebas unitarias',
          taskId: 3,
          durationMinutes: 60,
          date: localIsoAt(ref, '11:00:00'),
          mode: 'deepwork',
          notes: 'Validación de entradas'
        }
      ]
    },
    resources: [
      {
        id: 'res-1',
        title: 'Khan Academy',
        description: 'Práctica guiada de matemáticas, cálculo y economía.',
        url: 'https://es.khanacademy.org/math',
        accent: '#10b981'
      },
      {
        id: 'res-2',
        title: 'Google Scholar',
        description: 'Búsqueda de artículos académicos y referencias bibliográficas.',
        url: 'https://scholar.google.com/',
        accent: '#3b82f6'
      },
      {
        id: 'res-3',
        title: 'Coursera',
        description: 'Cursos complementarios y certificaciones universitarias.',
        url: 'https://www.coursera.org/',
        accent: '#d4af37'
      }
    ]
  };
}
