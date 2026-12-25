import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  calculateCourseResult,
  calculateOverallGpa,
  evaluateFormula,
  renameFormulaVariable,
  validateFormula
} from '../src/engine/formulaParser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '../src');

describe('formulaParser — weighted mode & scale clamping', () => {
  it('computes accurate weighted average when weights sum to 100', () => {
    const course = {
      id: 'c-1',
      formulaMode: 'weighted',
      evaluations: [
        { id: '1', code: 'PC1', weight: 20, score: 15 },
        { id: '2', code: 'PAR', weight: 30, score: 14 },
        { id: '3', code: 'FIN', weight: 50, score: 18 }
      ]
    };
    const res = calculateCourseResult(course, { gradeScaleMax: 20, passingGrade: 11 });
    // 15*0.2 + 14*0.3 + 18*0.5 = 3 + 4.2 + 9 = 16.2
    expect(res.hasGrades).toBe(true);
    expect(res.average).toBeCloseTo(16.2, 6);
    expect(res.status).toBe('pass');
    expect(res.warning).toBeNull();
  });

  it('warns on unequal/non-100 weights and normalizes weighted average accurately', () => {
    const course = {
      id: 'c-2',
      formulaMode: 'weighted',
      evaluations: [
        { id: '1', code: 'A', weight: 30, score: 12 },
        { id: '2', code: 'B', weight: 30, score: 18 }
      ]
    };
    const res = calculateCourseResult(course, { gradeScaleMax: 20, passingGrade: 11 });
    // (12*30 + 18*30) / 60 = 15
    expect(res.hasGrades).toBe(true);
    expect(res.average).toBeCloseTo(15, 6);
    expect(res.warning).toMatch(/60%/);
  });

  it('clamps scores exceeding gradeScaleMax and emits an out-of-scale warning', () => {
    const course = {
      id: 'c-3',
      formulaMode: 'weighted',
      evaluations: [
        { id: '1', code: 'A', weight: 50, score: 25 },
        { id: '2', code: 'B', weight: 50, score: -4 }
      ]
    };
    const res = calculateCourseResult(course, { gradeScaleMax: 20, passingGrade: 11 });
    // Clamped to 20 and 0 -> average 10
    expect(res.hasGrades).toBe(true);
    expect(res.average).toBeCloseTo(10, 6);
    expect(res.status).toBe('risk');
    expect(res.warning).toMatch(/escala/i);
  });

  it('classifies pass, risk, and fail statuses based on passingGrade and gradeScaleMax', () => {
    const passCourse = {
      formulaMode: 'weighted',
      evaluations: [{ code: 'FIN', weight: 100, score: 11 }]
    };
    const riskCourse = {
      formulaMode: 'weighted',
      evaluations: [{ code: 'FIN', weight: 100, score: 9 }] // >= 11 - 20*0.15 (8)
    };
    const failCourse = {
      formulaMode: 'weighted',
      evaluations: [{ code: 'FIN', weight: 100, score: 7 }]
    };
    const profile = { gradeScaleMax: 20, passingGrade: 11 };

    expect(calculateCourseResult(passCourse, profile).status).toBe('pass');
    expect(calculateCourseResult(riskCourse, profile).status).toBe('risk');
    expect(calculateCourseResult(failCourse, profile).status).toBe('fail');
  });
});

describe('formulaParser — custom formula evaluation', () => {
  it('respects arithmetic precedence, parentheses, unary minus, and case-insensitive codes', () => {
    const res = evaluateFormula('(pc1 + PC2) * 0.5 - -2 + 6 / 3', {
      PC1: 10,
      pc2: 14
    });
    // (10 + 14) * 0.5 - (-2) + 2 = 12 + 2 + 2 = 16
    expect(res.ok).toBe(true);
    expect(res.value).toBeCloseTo(16, 6);
  });

  it('evaluates AVG, SUM, MIN, MAX, DROP_LOWEST, and ROUND accurately', () => {
    const scope = { A: 10, B: 14, C: 18, D: 15.556 };

    expect(evaluateFormula('AVG(A, B, C)', scope).value).toBeCloseTo(14, 6);
    expect(evaluateFormula('SUM(A, B, C)', scope).value).toBeCloseTo(42, 6);
    expect(evaluateFormula('MIN(A, B, C)', scope).value).toBe(10);
    expect(evaluateFormula('MAX(A, B, C)', scope).value).toBe(18);
    expect(evaluateFormula('DROP_LOWEST(A, B, C)', scope).value).toBeCloseTo(16, 6);
    expect(evaluateFormula('DROP_LOWEST(A)', scope).value).toBe(10);
    expect(evaluateFormula('ROUND(D, 2)', scope).value).toBeCloseTo(15.56, 6);
    expect(evaluateFormula('ROUND(D)', scope).value).toBe(16);
  });

  it('handles division by zero safely without throwing and returns a warning', () => {
    const res = evaluateFormula('PC1 / (PC2 - PC2)', { PC1: 15, PC2: 10 });
    expect(res.ok).toBe(true);
    expect(res.value).toBe(0);
    expect(res.warning).toMatch(/cero/i);
  });

  it('evaluates custom formulas inside calculateCourseResult', () => {
    const course = {
      id: 'c-custom',
      formulaMode: 'custom',
      customFormula: '(DROP_LOWEST(PC1, PC2, PC3) * 0.4) + (PAR * 0.3) + (FIN * 0.3)',
      evaluations: [
        { code: 'PC1', weight: 15, score: 8 },
        { code: 'PC2', weight: 15, score: 16 },
        { code: 'PC3', weight: 10, score: 14 },
        { code: 'PAR', weight: 30, score: 15 },
        { code: 'FIN', weight: 30, score: 17 }
      ]
    };
    // DROP_LOWEST(8,16,14) = 15; 15*0.4 + 15*0.3 + 17*0.3 = 6 + 4.5 + 5.1 = 15.6
    const res = calculateCourseResult(course, { gradeScaleMax: 20, passingGrade: 11 });
    expect(res.hasGrades).toBe(true);
    expect(res.average).toBeCloseTo(15.6, 6);
    expect(res.warning).toBeNull();
  });
});

describe('formulaParser — validateFormula', () => {
  const available = ['PC1', 'PC2', 'PAR', 'FIN'];

  it('accepts valid formulas and returns referenced variable codes', () => {
    const check = validateFormula('(AVG(pc1, PC2) * 0.3) + (PAR * 0.35) + (FIN * 0.35)', available);
    expect(check.valid).toBe(true);
    expect(check.referencedCodes).toEqual(['PC1', 'PC2', 'PAR', 'FIN']);
  });

  it.each([
    ['empty string', ''],
    ['whitespace only', '   '],
    ['unclosed paren', '(PC1 + PC2'],
    ['trailing operator', 'PC1 +'],
    ['malformed number', '12.3.4 + PC1'],
    ['unsupported character', 'PC1 + $PC2'],
    ['unknown function', 'EVAL(PC1)'],
    ['empty function call', 'AVG()'],
    ['ROUND too many args', 'ROUND(PC1, 2, 3)'],
    ['unknown variable code', 'PC1 + UNKNOWN_CODE']
  ])('rejects invalid formula (%s)', (_label, expr) => {
    const check = validateFormula(expr, available);
    expect(check.valid).toBe(false);
    expect(typeof check.error).toBe('string');
    expect(check.error.length).toBeGreaterThan(0);
  });
});

describe('formulaParser — renameFormulaVariable', () => {
  it('renames exact variable tokens without mangling substrings or function names', () => {
    const original = '(P1 * 0.2) + (P10 * 0.3) + (AVG(P1, P11) * 0.5)';
    const renamed = renameFormulaVariable(original, 'P1', 'PR1');
    expect(renamed).toBe('(PR1 * 0.2) + (P10 * 0.3) + (AVG(PR1, P11) * 0.5)');
  });

  it('handles case-insensitive renaming and leaves invalid formulas intact', () => {
    expect(renameFormulaVariable('pc1 + pc2', 'PC1', 'LAB1')).toBe('LAB1 + pc2');
    expect(renameFormulaVariable('PC1 + @@@', 'PC1', 'LAB1')).toBe('PC1 + @@@');
    expect(renameFormulaVariable('', 'PC1', 'LAB1')).toBe('');
  });
});

describe('formulaParser — null vs 0 semantics & overall GPA', () => {
  it('treats all-null courses as ungraded and excludes them from overall GPA', () => {
    const courses = [
      {
        id: 'c-graded',
        code: 'C1',
        name: 'Graded',
        credits: 4,
        formulaMode: 'weighted',
        evaluations: [{ code: 'FIN', weight: 100, score: 16 }]
      },
      {
        id: 'c-ungraded',
        code: 'C2',
        name: 'Ungraded',
        credits: 5,
        formulaMode: 'weighted',
        evaluations: [
          { code: 'PC1', weight: 50, score: null },
          { code: 'FIN', weight: 50, score: null }
        ]
      }
    ];

    const ungradedRes = calculateCourseResult(courses[1], { gradeScaleMax: 20, passingGrade: 11 });
    expect(ungradedRes.hasGrades).toBe(false);
    expect(ungradedRes.average).toBeNull();
    expect(ungradedRes.status).toBe('ungraded');

    const gpaRes = calculateOverallGpa(courses, { gradeScaleMax: 20, passingGrade: 11 });
    expect(gpaRes.hasGrades).toBe(true);
    expect(gpaRes.activeCoursesCount).toBe(1);
    expect(gpaRes.totalActiveCredits).toBe(4);
    expect(gpaRes.totalCourseCredits).toBe(9);
    expect(gpaRes.gpa).toBeCloseTo(16, 6);
  });

  it('treats a real 0 score as graded and counts it in course average and overall GPA', () => {
    const courses = [
      {
        id: 'c-1',
        code: 'C1',
        name: 'Course 1',
        credits: 4,
        formulaMode: 'weighted',
        evaluations: [{ code: 'FIN', weight: 100, score: 16 }]
      },
      {
        id: 'c-zero',
        code: 'C2',
        name: 'Course Zero',
        credits: 4,
        formulaMode: 'weighted',
        evaluations: [{ code: 'FIN', weight: 100, score: 0 }]
      }
    ];

    const zeroRes = calculateCourseResult(courses[1], { gradeScaleMax: 20, passingGrade: 11 });
    expect(zeroRes.hasGrades).toBe(true);
    expect(zeroRes.average).toBe(0);
    expect(zeroRes.status).toBe('fail');

    const gpaRes = calculateOverallGpa(courses, { gradeScaleMax: 20, passingGrade: 11 });
    expect(gpaRes.activeCoursesCount).toBe(2);
    expect(gpaRes.gpa).toBeCloseTo(8, 6);
  });

  it('resolves null evaluations to 0 when mixed with at least one numeric score', () => {
    const course = {
      id: 'c-mixed',
      formulaMode: 'weighted',
      evaluations: [
        { code: 'PAR', weight: 50, score: 16 },
        { code: 'FIN', weight: 50, score: null }
      ]
    };
    const res = calculateCourseResult(course, { gradeScaleMax: 20, passingGrade: 11 });
    expect(res.hasGrades).toBe(true);
    expect(res.average).toBeCloseTo(8, 6);
  });

  it('computes credit-weighted overall GPA accurately', () => {
    const courses = [
      {
        id: 'c1',
        credits: 5,
        formulaMode: 'weighted',
        evaluations: [{ code: 'FIN', weight: 100, score: 18 }]
      },
      {
        id: 'c2',
        credits: 3,
        formulaMode: 'weighted',
        evaluations: [{ code: 'FIN', weight: 100, score: 10 }]
      }
    ];
    // (18*5 + 10*3) / 8 = 120 / 8 = 15
    const gpaRes = calculateOverallGpa(courses, { gradeScaleMax: 20, passingGrade: 11 });
    expect(gpaRes.gpa).toBeCloseTo(15, 6);
  });
});

describe('Security check — zero dynamic code execution in src/', () => {
  it('contains no eval() or new Function() calls in source modules', () => {
    const evalPattern = new RegExp(['\\b', 'e', 'v', 'a', 'l', '\\s*\\('].join(''), 'g');
    const newFnPattern = new RegExp(['n', 'e', 'w', '\\s+', 'F', 'u', 'n', 'c', 't', 'i', 'o', 'n', '\\s*\\('].join(''), 'g');

    function walkJs(dir) {
      const files = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...walkJs(full));
        } else if (entry.isFile() && /\.(js|mjs)$/.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    }

    const srcFiles = walkJs(SRC_DIR);
    expect(srcFiles.length).toBeGreaterThan(0);

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(evalPattern.test(content)).toBe(false);
      expect(newFnPattern.test(content)).toBe(false);
    }
  });
});
