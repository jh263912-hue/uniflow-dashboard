/**
 * Safe mathematical & academic grade formula tokenizer, recursive-descent parser,
 * evaluator, and variable renamer. Zero dynamic code execution.
 */

export const SUPPORTED_FUNCTIONS = new Set([
  'AVG',
  'SUM',
  'MIN',
  'MAX',
  'DROP_LOWEST',
  'ROUND'
]);

const TOKEN_TYPES = {
  NUMBER: 'NUMBER',
  IDENT: 'IDENT',
  OP: 'OP',
  LPAREN: 'LPAREN',
  RPAREN: 'RPAREN',
  COMMA: 'COMMA',
  EOF: 'EOF'
};

/**
 * Tokenizes a formula string into tokens with start/end offsets.
 * @param {string} expr
 * @returns {{ ok: boolean, tokens?: Array<{ type: string, value: string, start: number, end: number }>, error?: string }}
 */
export function tokenizeFormula(expr) {
  if (typeof expr !== 'string') {
    return { ok: false, error: 'La fórmula debe ser una cadena de texto.' };
  }

  const tokens = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      const start = i;
      let hasDot = false;
      let digitCount = 0;
      while (i < len && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') {
          if (hasDot) {
            return { ok: false, error: `Número mal formado cerca de "${expr.slice(start, i + 1)}".` };
          }
          hasDot = true;
        } else {
          digitCount++;
        }
        i++;
      }
      if (digitCount === 0) {
        return { ok: false, error: `Número inválido "." en posición ${start}.` };
      }
      tokens.push({ type: TOKEN_TYPES.NUMBER, value: expr.slice(start, i), start, end: i });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < len && /[A-Za-z0-9_]/.test(expr[i])) {
        i++;
      }
      tokens.push({ type: TOKEN_TYPES.IDENT, value: expr.slice(start, i), start, end: i });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: TOKEN_TYPES.OP, value: ch, start: i, end: i + 1 });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: TOKEN_TYPES.LPAREN, value: ch, start: i, end: i + 1 });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: TOKEN_TYPES.RPAREN, value: ch, start: i, end: i + 1 });
      i++;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: TOKEN_TYPES.COMMA, value: ch, start: i, end: i + 1 });
      i++;
      continue;
    }

    return { ok: false, error: `Carácter no permitido "${ch}" en la fórmula.` };
  }

  tokens.push({ type: TOKEN_TYPES.EOF, value: '', start: len, end: len });
  return { ok: true, tokens };
}

function parseTokens(tokens) {
  let pos = 0;
  const referenced = [];
  const referencedSet = new Set();

  function peek() {
    return tokens[pos] || tokens[tokens.length - 1];
  }

  function consume() {
    const tok = peek();
    pos++;
    return tok;
  }

  function parseExpression() {
    return parseAddSub();
  }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek().type === TOKEN_TYPES.OP && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    while (peek().type === TOKEN_TYPES.OP && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek().type === TOKEN_TYPES.OP && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const operand = parseUnary();
      return { kind: 'unary', op, operand };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();

    if (tok.type === TOKEN_TYPES.NUMBER) {
      consume();
      const num = Number(tok.value);
      if (!Number.isFinite(num)) {
        throw new Error(`Número inválido "${tok.value}".`);
      }
      return { kind: 'number', value: num };
    }

    if (tok.type === TOKEN_TYPES.IDENT) {
      consume();
      const upperName = tok.value.toUpperCase();

      if (peek().type === TOKEN_TYPES.LPAREN) {
        if (!SUPPORTED_FUNCTIONS.has(upperName)) {
          throw new Error(`Función no soportada: ${tok.value}.`);
        }
        consume(); // '('
        const args = [];
        if (peek().type === TOKEN_TYPES.RPAREN) {
          throw new Error(`La función ${upperName}() requiere al menos 1 argumento.`);
        }
        args.push(parseExpression());
        while (peek().type === TOKEN_TYPES.COMMA) {
          consume(); // ','
          args.push(parseExpression());
        }
        if (peek().type !== TOKEN_TYPES.RPAREN) {
          throw new Error(`Se esperaba ")" después de los argumentos de ${upperName}().`);
        }
        consume(); // ')'

        if (upperName === 'ROUND' && args.length > 2) {
          throw new Error('ROUND() acepta máximo 2 argumentos: ROUND(valor, decimales).');
        }

        return { kind: 'call', name: upperName, args };
      }

      if (!referencedSet.has(upperName)) {
        referencedSet.add(upperName);
        referenced.push(upperName);
      }
      return { kind: 'var', name: upperName, rawName: tok.value };
    }

    if (tok.type === TOKEN_TYPES.LPAREN) {
      consume();
      const inner = parseExpression();
      if (peek().type !== TOKEN_TYPES.RPAREN) {
        throw new Error('Falta cerrar paréntesis ")".');
      }
      consume();
      return inner;
    }

    if (tok.type === TOKEN_TYPES.EOF) {
      throw new Error('Expresión incompleta al final de la fórmula.');
    }

    throw new Error(`Token inesperado "${tok.value}".`);
  }

  if (tokens.length === 1 && tokens[0].type === TOKEN_TYPES.EOF) {
    throw new Error('La fórmula no puede estar vacía.');
  }

  const ast = parseExpression();
  if (peek().type !== TOKEN_TYPES.EOF) {
    throw new Error(`Token inesperado "${peek().value}" en la fórmula.`);
  }

  return { ast, referencedCodes: referenced };
}

function normalizeScopeMap(scopeMap) {
  const normalized = new Map();
  if (!scopeMap) return normalized;

  if (scopeMap instanceof Map) {
    for (const [k, v] of scopeMap.entries()) {
      normalized.set(String(k).trim().toUpperCase(), v);
    }
  } else if (typeof scopeMap === 'object') {
    for (const [k, v] of Object.entries(scopeMap)) {
      normalized.set(String(k).trim().toUpperCase(), v);
    }
  }
  return normalized;
}

function evalAst(node, scope, warnings) {
  switch (node.kind) {
    case 'number':
      return node.value;

    case 'var': {
      if (!scope.has(node.name)) {
        throw new Error(`Código no encontrado: ${node.rawName}`);
      }
      const rawVal = scope.get(node.name);
      const numeric = rawVal === null || rawVal === undefined || rawVal === '' ? 0 : Number(rawVal);
      if (!Number.isFinite(numeric)) {
        throw new Error(`Valor numérico inválido para ${node.rawName}.`);
      }
      return numeric;
    }

    case 'unary': {
      const val = evalAst(node.operand, scope, warnings);
      return node.op === '-' ? -val : val;
    }

    case 'binary': {
      const left = evalAst(node.left, scope, warnings);
      const right = evalAst(node.right, scope, warnings);
      switch (node.op) {
        case '+':
          return left + right;
        case '-':
          return left - right;
        case '*':
          return left * right;
        case '/':
          if (right === 0) {
            warnings.push('División entre cero evaluada como 0.');
            return 0;
          }
          return left / right;
        default:
          throw new Error(`Operador no soportado: ${node.op}`);
      }
    }

    case 'call': {
      const values = node.args.map((arg) => evalAst(arg, scope, warnings));
      switch (node.name) {
        case 'SUM':
          return values.reduce((acc, v) => acc + v, 0);
        case 'AVG':
          return values.length > 0 ? values.reduce((acc, v) => acc + v, 0) / values.length : 0;
        case 'MIN':
          return Math.min(...values);
        case 'MAX':
          return Math.max(...values);
        case 'DROP_LOWEST': {
          if (values.length === 0) return 0;
          if (values.length === 1) return values[0];
          const minVal = Math.min(...values);
          const sumAll = values.reduce((acc, v) => acc + v, 0);
          return (sumAll - minVal) / (values.length - 1);
        }
        case 'ROUND': {
          const val = values[0] ?? 0;
          const decimals = values.length > 1 ? Math.min(10, Math.max(0, Math.trunc(values[1]))) : 0;
          const factor = 10 ** decimals;
          return Math.round((val + Number.EPSILON) * factor) / factor;
        }
        default:
          throw new Error(`Función no soportada: ${node.name}`);
      }
    }

    default:
      throw new Error('Nodo de fórmula desconocido.');
  }
}

/**
 * Validates a custom grade formula without executing arbitrary code.
 * @param {string} expr
 * @param {string[]|Set<string>|null} [availableCodes=null]
 * @returns {{ valid: boolean, error?: string, referencedCodes: string[] }}
 */
export function validateFormula(expr, availableCodes = null) {
  const tokenized = tokenizeFormula(expr);
  if (!tokenized.ok) {
    return { valid: false, error: tokenized.error, referencedCodes: [] };
  }

  let parsed;
  try {
    parsed = parseTokens(tokenized.tokens);
  } catch (err) {
    return { valid: false, error: err.message, referencedCodes: [] };
  }

  if (availableCodes !== null && availableCodes !== undefined) {
    const allowedSet = new Set(
      Array.from(availableCodes, (c) => String(c).trim().toUpperCase()).filter(Boolean)
    );
    const missing = parsed.referencedCodes.filter((code) => !allowedSet.has(code));
    if (missing.length > 0) {
      return {
        valid: false,
        error: `Código no encontrado: ${missing.join(', ')}`,
        referencedCodes: parsed.referencedCodes
      };
    }
  }

  return { valid: true, referencedCodes: parsed.referencedCodes };
}

/**
 * Evaluates a custom grade formula safely against a variable scope map.
 * @param {string} expr
 * @param {Record<string, number|null>|Map<string, number|null>} [scopeMap={}]
 * @returns {{ ok: boolean, value: number, error?: string, warning?: string }}
 */
export function evaluateFormula(expr, scopeMap = {}) {
  const tokenized = tokenizeFormula(expr);
  if (!tokenized.ok) {
    return { ok: false, value: 0, error: tokenized.error };
  }

  let parsed;
  try {
    parsed = parseTokens(tokenized.tokens);
  } catch (err) {
    return { ok: false, value: 0, error: err.message };
  }

  const scope = normalizeScopeMap(scopeMap);
  const warnings = [];

  try {
    const result = evalAst(parsed.ast, scope, warnings);
    if (!Number.isFinite(result)) {
      return { ok: false, value: 0, error: 'El resultado de la fórmula no es un número finito.' };
    }
    const output = { ok: true, value: result };
    if (warnings.length > 0) {
      output.warning = warnings[0];
    }
    return output;
  } catch (err) {
    return { ok: false, value: 0, error: err.message };
  }
}

/**
 * Safely renames variable identifier tokens in a formula string without
 * corrupting substrings or function names.
 * @param {string} expr
 * @param {string} oldCode
 * @param {string} newCode
 * @returns {string}
 */
export function renameFormulaVariable(expr, oldCode, newCode) {
  if (typeof expr !== 'string' || !expr.trim()) return typeof expr === 'string' ? expr : '';
  const targetOld = String(oldCode || '').trim().toUpperCase();
  const replacement = String(newCode || '').trim();
  if (!targetOld || !replacement || targetOld === replacement.toUpperCase() && oldCode === replacement) {
    return expr;
  }

  const tokenized = tokenizeFormula(expr);
  if (!tokenized.ok) {
    return expr;
  }

  const tokens = tokenized.tokens;
  const edits = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];
    if (
      tok.type === TOKEN_TYPES.IDENT &&
      next.type !== TOKEN_TYPES.LPAREN &&
      tok.value.toUpperCase() === targetOld
    ) {
      edits.push({ start: tok.start, end: tok.end });
    }
  }

  let updated = expr;
  for (let i = edits.length - 1; i >= 0; i--) {
    const { start, end } = edits[i];
    updated = updated.slice(0, start) + replacement + updated.slice(end);
  }
  return updated;
}

function clampScore(value, maxScale) {
  return Math.min(maxScale, Math.max(0, value));
}

function computeWeightedAverage(evaluations, scaleMax) {
  if (!evaluations.length) {
    return { average: 0, warning: null };
  }

  let totalWeight = 0;
  let weightedSum = 0;
  let plainSum = 0;

  for (const ev of evaluations) {
    const weight = Number(ev.weight);
    const safeWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;
    const score = ev._resolvedScore;
    totalWeight += safeWeight;
    weightedSum += score * safeWeight;
    plainSum += score;
  }

  const warning =
    Math.abs(totalWeight - 100) > 0.01
      ? `La suma de pesos es ${Number(totalWeight.toFixed(2))}% (recomendado 100%).`
      : null;

  const rawAvg = totalWeight > 0 ? weightedSum / totalWeight : plainSum / evaluations.length;
  return {
    average: clampScore(rawAvg, scaleMax),
    warning
  };
}

/**
 * Calculates a course's average, status, and warnings while enforcing `null` (ungraded)
 * vs `0` (real zero score) semantics.
 * @param {object} course
 * @param {object} [profile={}]
 * @returns {{ hasGrades: boolean, average: number|null, status: 'ungraded'|'pass'|'risk'|'fail', warning: string|null }}
 */
export function calculateCourseResult(course, profile = {}) {
  const scaleMax =
    Number.isFinite(Number(profile?.gradeScaleMax)) && Number(profile.gradeScaleMax) > 0
      ? Number(profile.gradeScaleMax)
      : 20;
  const passingGrade =
    Number.isFinite(Number(profile?.passingGrade)) && Number(profile.passingGrade) >= 0
      ? Math.min(scaleMax, Number(profile.passingGrade))
      : Math.min(scaleMax, 11);

  const evaluations = Array.isArray(course?.evaluations) ? course.evaluations : [];
  const warnings = [];
  let hasAnyNumericScore = false;
  let hasOutOfScaleScore = false;

  const resolvedEvaluations = evaluations.map((ev, index) => {
    const rawScore = ev?.score;
    const isEntered =
      rawScore !== null &&
      rawScore !== undefined &&
      rawScore !== '' &&
      Number.isFinite(Number(rawScore));

    if (isEntered) {
      hasAnyNumericScore = true;
      const numeric = Number(rawScore);
      if (numeric < 0 || numeric > scaleMax) {
        hasOutOfScaleScore = true;
      }
      return {
        ...ev,
        code: String(ev?.code || `EV${index + 1}`).trim(),
        _resolvedScore: clampScore(numeric, scaleMax)
      };
    }

    return {
      ...ev,
      code: String(ev?.code || `EV${index + 1}`).trim(),
      _resolvedScore: 0
    };
  });

  if (hasOutOfScaleScore) {
    warnings.push(`Hay notas fuera de la escala [0, ${scaleMax}]; se ajustaron al límite.`);
  }

  const availableCodes = resolvedEvaluations.map((ev) => ev.code);

  if (!hasAnyNumericScore) {
    if (course?.formulaMode === 'custom') {
      const check = validateFormula(course.customFormula || '', availableCodes);
      if (!check.valid && check.error) {
        warnings.push(check.error);
      }
    } else if (resolvedEvaluations.length > 0) {
      const weightRes = computeWeightedAverage(resolvedEvaluations, scaleMax);
      if (weightRes.warning) {
        warnings.push(weightRes.warning);
      }
    }

    return {
      hasGrades: false,
      average: null,
      status: 'ungraded',
      warning: warnings.length > 0 ? warnings.join(' ') : null
    };
  }

  let average = 0;

  if (course?.formulaMode === 'custom') {
    const check = validateFormula(course.customFormula || '', availableCodes);
    if (!check.valid) {
      if (check.error) warnings.push(check.error);
      const fallback = computeWeightedAverage(resolvedEvaluations, scaleMax);
      average = fallback.average;
    } else {
      const scope = {};
      for (const ev of resolvedEvaluations) {
        scope[ev.code] = ev._resolvedScore;
      }
      const evalRes = evaluateFormula(course.customFormula, scope);
      if (!evalRes.ok) {
        if (evalRes.error) warnings.push(evalRes.error);
        const fallback = computeWeightedAverage(resolvedEvaluations, scaleMax);
        average = fallback.average;
      } else {
        if (evalRes.warning) warnings.push(evalRes.warning);
        average = clampScore(evalRes.value, scaleMax);
      }
    }
  } else {
    const weighted = computeWeightedAverage(resolvedEvaluations, scaleMax);
    average = weighted.average;
    if (weighted.warning) warnings.push(weighted.warning);
  }

  const riskThreshold = Math.max(0, passingGrade - scaleMax * 0.15);
  let status = 'fail';
  if (average >= passingGrade) {
    status = 'pass';
  } else if (average >= riskThreshold) {
    status = 'risk';
  }

  return {
    hasGrades: true,
    average,
    status,
    warning: warnings.length > 0 ? warnings.join(' ') : null
  };
}

/**
 * Computes credit-weighted GPA across courses with `hasGrades === true` only.
 * @param {Array<object>} courses
 * @param {object} [profile={}]
 * @returns {{ hasGrades: boolean, gpa: number|null, activeCoursesCount: number, totalActiveCredits: number, totalCourseCredits: number, totalPoints: number, breakdown: Array<object> }}
 */
export function calculateOverallGpa(courses, profile = {}) {
  const list = Array.isArray(courses) ? courses : [];
  let activeCoursesCount = 0;
  let totalActiveCredits = 0;
  let totalCourseCredits = 0;
  let totalPoints = 0;
  let fallbackSum = 0;
  const breakdown = [];

  for (const course of list) {
    const rawCredits = Number(course?.credits);
    const credits = Number.isFinite(rawCredits) && rawCredits > 0 ? rawCredits : 0;
    totalCourseCredits += credits;

    const result = calculateCourseResult(course, profile);
    breakdown.push({
      courseId: course?.id || '',
      code: course?.code || '',
      name: course?.name || '',
      credits,
      ...result
    });

    if (result.hasGrades && result.average !== null) {
      activeCoursesCount++;
      totalActiveCredits += credits;
      totalPoints += result.average * credits;
      fallbackSum += result.average;
    }
  }

  if (activeCoursesCount === 0) {
    return {
      hasGrades: false,
      gpa: null,
      activeCoursesCount: 0,
      totalActiveCredits: 0,
      totalCourseCredits,
      totalPoints: 0,
      breakdown
    };
  }

  const gpa =
    totalActiveCredits > 0 ? totalPoints / totalActiveCredits : fallbackSum / activeCoursesCount;

  return {
    hasGrades: true,
    gpa,
    activeCoursesCount,
    totalActiveCredits,
    totalCourseCredits,
    totalPoints,
    breakdown
  };
}
