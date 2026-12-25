import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_DIR = path.resolve(__dirname, '..');

const PREVIEW_PORT = 4173;
const BASE_URL = `http://localhost:${PREVIEW_PORT}`;
const SESSION_NAME = 'unidash-e2e';
const IS_WIN = process.platform === 'win32';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findFileRecursive(dir, filenameSet, maxDepth = 5) {
  if (!dir || maxDepth < 0 || !fs.existsSync(dir)) return null;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && filenameSet.has(entry.name)) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, filenameSet, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

function resolveAgentBrowserBin() {
  if (IS_WIN) {
    const npxCache = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
    const targets = new Set(['agent-browser.exe', 'agent-browser-win32-x64.exe']);
    let found = findFileRecursive(npxCache, targets, 6);
    if (!found) {
      spawnSync('npx', ['--yes', 'agent-browser', '--version'], {
        cwd: PROJECT_DIR,
        shell: true,
        stdio: 'ignore',
        timeout: 60000
      });
      found = findFileRecursive(npxCache, targets, 6);
    }
    if (found) return { cmd: found, prefixArgs: [], shell: false };
    return { cmd: 'npx', prefixArgs: ['--yes', 'agent-browser'], shell: true };
  }

  const whichRes = spawnSync('which', ['agent-browser'], { encoding: 'utf8' });
  if (whichRes.status === 0 && whichRes.stdout.trim()) {
    return { cmd: whichRes.stdout.trim().split(/\r?\n/)[0], prefixArgs: [], shell: false };
  }
  return { cmd: 'npx', prefixArgs: ['--yes', 'agent-browser'], shell: false };
}

const BROWSER_BIN = resolveAgentBrowserBin();

function runBrowser(args, { allowFail = false } = {}) {
  const fullArgs = [...BROWSER_BIN.prefixArgs, '--session', SESSION_NAME, ...args];
  const res = spawnSync(BROWSER_BIN.cmd, fullArgs, {
    cwd: PROJECT_DIR,
    shell: BROWSER_BIN.shell,
    encoding: 'utf8',
    timeout: 45000
  });

  if (res.status !== 0 && !allowFail) {
    throw new Error(
      `agent-browser failed (${args.join(' ')}):\nSTDOUT: ${res.stdout}\nSTDERR: ${res.stderr}`
    );
  }
  return res;
}

function evalJs(scriptSource) {
  const b64 = Buffer.from(scriptSource, 'utf8').toString('base64');
  const res = runBrowser(['eval', '-b', b64, '--json']);
  const parsed = JSON.parse(res.stdout.trim());
  if (!parsed.success) {
    throw new Error(`evalJs failed: ${JSON.stringify(parsed)}`);
  }
  return parsed.data?.result;
}

function clickSelector(selector) {
  runBrowser(['click', selector]);
}

function fillSelector(selector, value) {
  runBrowser(['fill', selector, String(value)]);
}

function selectSelector(selector, value) {
  runBrowser(['select', selector, String(value)]);
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
    } catch {
      // Server not ready yet
    }
    await sleep(250);
  }
  throw new Error(`Preview server did not become ready at ${url} within ${timeoutMs}ms`);
}

function stopProcessTree(proc) {
  if (!proc || proc.killed) return;
  try {
    if (IS_WIN && proc.pid) {
      execFileSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // Ignore cleanup errors
  }
}

function assertNoAuthorPii(text) {
  const patterns = [
    new RegExp(['j', 'o', 'a', 'q', 'u', '[ií]', 'n'].join(''), 'i'),
    new RegExp(['h', 'e', 'n', 'r', '[ií]', 'q', 'u', 'e', 'z'].join(''), 'i'),
    new RegExp(['\\b', 'u', 'r', 'p', '\\b'].join(''), 'i'),
    new RegExp(['u', 'r', 'p', '\\.', 'e', 'd', 'u', '\\.', 'p', 'e'].join(''), 'i'),
    new RegExp(['c', 'a', 's', 'a', 's', '\\s+', 'q', 'u', 'i', 's', 'p', 'e'].join(''), 'i'),
    new RegExp(['r', 'o', 's', 'a', 's', '\\s+', 'l', 'o', 'p', 'e', 'z'].join(''), 'i'),
    new RegExp(['\\b', 'd', '-', '2', '0', '8', '\\b'].join(''), 'i'),
    new RegExp(['\\b', 'd', '-', '3', '1', '2', '\\b'].join(''), 'i'),
    new RegExp(['\\b', '3', '4', '-', '3', '0', '2', '\\b'].join(''), 'i')
  ];
  for (const re of patterns) {
    assert.equal(re.test(text), false, `Found forbidden PII pattern ${re} on rendered page`);
  }
}

function checkBrowserErrors(stepLabel) {
  const errorsRes = runBrowser(['errors', '--json']);
  const errorsData = JSON.parse(errorsRes.stdout.trim());
  const pageErrors = errorsData?.data?.errors || [];
  assert.equal(
    pageErrors.length,
    0,
    `[${stepLabel}] Uncaught page errors detected: ${JSON.stringify(pageErrors)}`
  );

  const consoleRes = runBrowser(['console', '--json']);
  const consoleData = JSON.parse(consoleRes.stdout.trim());
  const messages = consoleData?.data?.messages || [];
  const severe = messages.filter((m) => m.type === 'error' || m.level === 'error');
  assert.equal(
    severe.length,
    0,
    `[${stepLabel}] Console errors detected: ${JSON.stringify(severe)}`
  );
}

async function runE2E() {
  console.log('Starting local Vite preview server...');
  const previewProc = spawn('npm', ['run', 'preview'], {
    cwd: PROJECT_DIR,
    shell: IS_WIN,
    stdio: 'pipe'
  });

  try {
    await waitForServer(BASE_URL);
    console.log(`Preview server ready at ${BASE_URL}`);

    // Ensure clean session
    runBrowser(['close'], { allowFail: true });
    runBrowser(['set', 'viewport', '1440', '900']);
    runBrowser(['open', BASE_URL]);
    runBrowser(['wait', '--load', 'load']);
    runBrowser(['wait', '[data-testid="overview-greeting"]']);

    // Clear localStorage and reload to guarantee deterministic initial state
    evalJs('localStorage.clear();');
    runBrowser(['reload']);
    runBrowser(['wait', '--load', 'load']);
    runBrowser(['wait', '[data-testid="overview-greeting"]']);
    runBrowser(['console', '--clear']);
    runBrowser(['errors', '--clear']);

    // 1. Initial Load & Zero PII / Zero Errors
    const initialBody = evalJs('document.body.innerText');
    assert.ok(initialBody.includes('Hola de nuevo, Estudiante.'), 'Default greeting should render');
    assertNoAuthorPii(initialBody);
    const onboardingHidden = evalJs('document.getElementById("onboarding-banner").hidden');
    assert.equal(onboardingHidden, false, 'Onboarding banner should be visible on first visit');
    checkBrowserErrors('initial-load');
    console.log('PASS [1/11] Initial load, zero PII, zero console/page errors');

    // 2. Profile / Settings Customization
    clickSelector('[data-testid="open-settings-btn"]');
    runBrowser(['wait', '[data-testid="settings-form"]']);
    fillSelector('[data-testid="settings-student-name"]', 'María López');
    fillSelector('[data-testid="settings-brand-prefix"]', 'MiCampus');
    fillSelector('[data-testid="settings-institution"]', 'Universidad Nacional');
    fillSelector('[data-testid="settings-currency"]', '€');
    fillSelector('[data-testid="settings-scale-max"]', '20');
    fillSelector('[data-testid="settings-passing-grade"]', '12');
    fillSelector('[data-testid="settings-gpa-goal"]', '15');
    clickSelector('[data-testid="settings-save-btn"]');

    const updatedGreeting = evalJs('document.getElementById("overview-greeting").textContent');
    assert.equal(updatedGreeting, 'Hola de nuevo, María López.');
    assert.equal(evalJs('document.getElementById("brand-prefix").textContent'), 'MiCampus');
    assert.ok(
      evalJs('document.getElementById("overview-institution-pill").textContent').includes('Universidad Nacional')
    );
    console.log('PASS [2/11] Settings profile/brand/currency/scale customization');

    // 3. Overview Milestones CRUD
    clickSelector('[data-testid="manage-milestones-btn"]');
    runBrowser(['wait', '[data-testid="milestone-add-form"]']);
    const threeDaysFromNow = evalJs(`(() => {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    })()`);
    fillSelector('[data-testid="milestone-title-input"]', 'Sustentación Final');
    fillSelector('[data-testid="milestone-date-input"]', threeDaysFromNow);
    clickSelector('[data-testid="milestone-save-btn"]');
    clickSelector('[data-testid="app-modal-close"]');

    assert.equal(evalJs('document.getElementById("milestone-name").textContent'), 'Sustentación Final');
    assert.equal(evalJs('document.getElementById("countdown").textContent'), '3 días');
    console.log('PASS [3/11] Overview milestone creation & countdown');

    // 4. Calendario y Horario CRUD (weekend slot + calendar event)
    clickSelector('[data-testid="nav-tab-calendario"]');
    clickSelector('[data-testid="add-schedule-slot-btn"]');
    runBrowser(['wait', '[data-testid="schedule-slot-form"]']);
    selectSelector('[data-testid="slot-day-select"]', 'Sábado');
    fillSelector('[data-testid="slot-start-input"]', '11:00');
    fillSelector('[data-testid="slot-end-input"]', '13:00');
    fillSelector('[data-testid="slot-room-input"]', 'Lab S-10');
    clickSelector('[data-testid="slot-save-btn"]');

    const scheduleText = evalJs('document.getElementById("schedule-table-body").innerText');
    assert.ok(scheduleText.includes('11:00 - 13:00'), 'Custom slot time should appear in table');
    assert.ok(scheduleText.includes('Lab S-10'), 'Weekend slot room should appear in table');

    clickSelector('[data-testid="add-calendar-event-btn"]');
    runBrowser(['wait', '[data-testid="calendar-event-form"]']);
    fillSelector('[data-testid="cal-event-title-input"]', 'Exposición E2E');
    clickSelector('[data-testid="cal-event-save-btn"]');
    const calGridText = evalJs('document.getElementById("calendar-grid").innerText');
    assert.ok(calGridText.includes('Exposición E2E'), 'Calendar event should appear in grid');
    console.log('PASS [4/11] Weekly schedule weekend slot & calendar event CRUD');

    // 5. Tareas CRUD & XSS Neutralization
    clickSelector('[data-testid="nav-tab-tareas"]');
    evalJs('window.__xssFired = false; window.alert = () => { window.__xssFired = true; };');
    const xssTaskText = '<img src=x onerror="window.__xssFired=true;alert(1)">Tarea E2E';
    fillSelector('[data-testid="task-name-input"]', xssTaskText);
    clickSelector('[data-testid="task-submit-btn"]');

    const taskCheck = evalJs(`(() => {
      const list = document.getElementById('full-task-list');
      const imgs = list.querySelectorAll('img');
      const firstEditBtn = list.querySelector('[data-testid^="edit-task-"]');
      const taskId = firstEditBtn ? firstEditBtn.getAttribute('data-testid').replace('edit-task-', '') : '';
      return {
        text: list.innerText,
        imgCount: imgs.length,
        xssFired: window.__xssFired,
        taskId
      };
    })()`);
    assert.equal(taskCheck.imgCount, 0, 'XSS payload must not create an <img> element');
    assert.equal(taskCheck.xssFired, false, 'XSS payload must never execute');
    assert.ok(taskCheck.text.includes('Tarea E2E'), 'Escaped task text should render');

    clickSelector(`[data-testid="edit-task-${taskCheck.taskId}"]`);
    runBrowser(['wait', '[data-testid="edit-task-form"]']);
    fillSelector('[data-testid="edit-task-text-input"]', `${xssTaskText} Editada`);
    clickSelector('[data-testid="edit-task-save-btn"]');
    assert.ok(
      evalJs('document.getElementById("full-task-list").innerText').includes('Editada'),
      'Edited task text should render'
    );
    clickSelector(`[data-testid="toggle-task-${taskCheck.taskId}"]`);
    assert.equal(
      evalJs(`document.querySelector('[data-testid="task-item-${taskCheck.taskId}"]').classList.contains('completed')`),
      true,
      'Toggled task should have completed class'
    );
    console.log('PASS [5/11] Tasks CRUD & XSS payload neutralization');

    // 6. Estudio (Task Mode) Settings & Manual Session CRUD
    clickSelector('[data-testid="nav-tab-estudio"]');
    clickSelector('[data-testid="open-study-settings-btn"]');
    runBrowser(['wait', '[data-testid="study-settings-form"]']);
    fillSelector('[data-testid="study-settings-goal-input"]', '5');
    fillSelector('[data-testid="study-settings-pomo-work"]', '30');
    fillSelector('[data-testid="study-settings-deep-work"]', '60');
    clickSelector('[data-testid="study-settings-save-btn"]');

    assert.ok(evalJs('document.getElementById("btn-mode-pomodoro").textContent').includes('30/'));
    assert.equal(evalJs('document.getElementById("timer-time-display").textContent'), '30:00');
    assert.equal(evalJs('document.getElementById("study-kpi-goal-label").textContent'), '5.0h');

    clickSelector('[data-testid="open-manual-study-btn"]');
    runBrowser(['wait', '[data-testid="manual-study-form"]']);
    fillSelector('[data-testid="manual-study-minutes"]', '45');
    fillSelector('[data-testid="manual-study-topic"]', 'Repaso E2E');
    clickSelector('[data-testid="manual-study-save-btn"]');

    const studySessionInfo = evalJs(`(() => {
      const list = document.getElementById('study-sessions-list');
      const editBtn = list.querySelector('[data-testid^="edit-study-session-"]');
      return {
        text: list.innerText,
        todayText: document.getElementById('study-kpi-today').textContent,
        firstId: editBtn ? editBtn.getAttribute('data-testid').replace('edit-study-session-', '') : ''
      };
    })()`);
    assert.ok(studySessionInfo.text.includes('Repaso E2E'), 'Manual study session should appear');
    assert.notEqual(studySessionInfo.todayText, '0h 0m', 'Study KPI today should update');

    clickSelector(`[data-testid="edit-study-session-${studySessionInfo.firstId}"]`);
    runBrowser(['wait', '[data-testid="manual-study-form"]']);
    fillSelector('[data-testid="manual-study-minutes"]', '60');
    clickSelector('[data-testid="manual-study-save-btn"]');
    assert.ok(
      evalJs('document.getElementById("study-sessions-list").innerText').includes('1h 0m'),
      'Edited study session duration should show 1h 0m'
    );

    // Regression: paused study timer must preserve reduced countdown across tab switches
    clickSelector('[data-testid="timer-start-btn"]');
    await sleep(2200);
    clickSelector('[data-testid="timer-start-btn"]'); // pause
    const pausedTimerText = evalJs('document.getElementById("timer-time-display").textContent');
    assert.notEqual(
      pausedTimerText,
      '30:00',
      `Timer should have counted down from 30:00 before pause (got ${pausedTimerText})`
    );
    clickSelector('[data-testid="nav-tab-inicio"]');
    clickSelector('[data-testid="nav-tab-estudio"]');
    await sleep(150);
    assert.equal(
      evalJs('document.getElementById("timer-time-display").textContent'),
      pausedTimerText,
      'Paused timer must preserve reduced countdown after switching tabs (inicio -> estudio)'
    );
    clickSelector('[data-testid="timer-reset-btn"]');
    assert.equal(
      evalJs('document.getElementById("timer-time-display").textContent'),
      '30:00',
      'Timer reset should cleanly restore 30:00'
    );
    console.log('PASS [6/11] Study Mode timer settings, paused tab-switch persistence & manual session CRUD');

    // 7. Finanzas (Categories, Transactions, Chart Toggle, Export CSV)
    clickSelector('[data-testid="nav-tab-finanzas"]');
    clickSelector('[data-testid="manage-categories-btn"]');
    runBrowser(['wait', '[data-testid="add-category-form"]']);
    fillSelector('[data-testid="new-finance-category-input"]', 'Suscripciones');
    clickSelector('[data-testid="add-category-submit-btn"]');
    clickSelector('[data-testid="app-modal-close"]');

    assert.ok(evalJs('document.getElementById("total-balance").textContent').includes('€'));
    selectSelector('[data-testid="finance-type-select"]', 'gasto');
    fillSelector('[data-testid="finance-concept-input"]', 'Libro Digital');
    fillSelector('[data-testid="finance-amount-input"]', '25.50');
    selectSelector('[data-testid="finance-category-select"]', 'Suscripciones');
    clickSelector('[data-testid="finance-submit-btn"]');

    assert.ok(evalJs('document.getElementById("tx-list-container").innerText').includes('Libro Digital'));
    assert.ok(evalJs('document.getElementById("tx-list-container").innerText').includes('25.50'));

    // Edit first transaction
    evalJs('document.querySelector("#tx-list-container [title=\\"Editar movimiento\\"]").click()');
    runBrowser(['wait', '#app-modal form']);
    evalJs(`(() => {
      const numInput = document.querySelector('#app-modal input[type="number"]');
      numInput.value = '30.00';
      document.querySelector('#app-modal form button[type="submit"]').click();
    })()`);
    assert.ok(evalJs('document.getElementById("tx-list-container").innerText').includes('30.00'));

    // Toggle weekly chart view and verify .active state
    clickSelector('[data-testid="finance-chart-weekly"]');
    assert.equal(evalJs('document.getElementById("finance-chart-weekly").classList.contains("active")'), true);
    assert.equal(evalJs('document.getElementById("finance-chart-daily").classList.contains("active")'), false);

    // Export CSV button
    clickSelector('[data-testid="export-finances-csv-btn"]');
    assert.ok(
      evalJs('document.getElementById("toast-container").innerText').includes('finanzas_dashboard.csv')
    );
    console.log('PASS [7/11] Finances category/tx CRUD, chart toggle & CSV export');

    // 8. Recursos (Unsafe URL Rejection & Valid Resource with rel="noopener noreferrer")
    clickSelector('[data-testid="nav-tab-recursos"]');
    clickSelector('[data-testid="add-resource-btn"]');
    runBrowser(['wait', '[data-testid="resource-form"]']);
    fillSelector('[data-testid="resource-title-input"]', 'Malicious');
    fillSelector('[data-testid="resource-url-input"]', 'javascript:alert(1)');
    clickSelector('[data-testid="resource-save-btn"]');

    assert.equal(evalJs('document.getElementById("app-modal").hidden'), false, 'Unsafe URL must stay blocked in modal');
    assert.equal(evalJs('document.getElementById("resources-grid").innerText.includes("Malicious")'), false);

    fillSelector('[data-testid="resource-title-input"]', 'MDN Docs');
    fillSelector('[data-testid="resource-url-input"]', 'https://developer.mozilla.org/es/');
    clickSelector('[data-testid="resource-save-btn"]');

    const mdnCheck = evalJs(`(() => {
      const links = Array.from(document.querySelectorAll('#resources-grid a'));
      const mdn = links.find((a) => a.href.includes('developer.mozilla.org'));
      return mdn ? { href: mdn.href, target: mdn.target, rel: mdn.rel } : null;
    })()`);
    assert.ok(mdnCheck, 'Valid resource link should render');
    assert.equal(mdnCheck.target, '_blank');
    assert.ok(mdnCheck.rel.includes('noopener') && mdnCheck.rel.includes('noreferrer'));
    console.log('PASS [8/11] Resources XSS URL rejection & safe external link');

    // 9. Promedios (Course Creation, Evaluation Rename, Custom Formula, 0 vs null)
    clickSelector('[data-testid="nav-tab-promedios"]');
    clickSelector('[data-testid="add-course-btn"]');
    runBrowser(['wait', '[data-testid="course-metadata-form"]']);
    fillSelector('[data-testid="course-code-input"]', 'ECON-999');
    fillSelector('[data-testid="course-name-input"]', 'Econometría E2E');
    fillSelector('[data-testid="course-credits-input"]', '5');
    clickSelector('[data-testid="course-save-btn"]');

    const newCourseId = evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid^="course-card-"]'));
      const match = cards.find((c) => c.innerText.includes('Econometría E2E'));
      return match ? match.getAttribute('data-testid').replace('course-card-', '') : '';
    })()`);
    assert.ok(newCourseId, 'New course card should render');
    assert.equal(
      evalJs(`document.querySelector('[data-testid="course-avg-${newCourseId}"]').textContent`),
      '--',
      'All-null course should display --'
    );

    // Edit evaluations and switch to custom formula
    clickSelector(`[data-testid="edit-course-formula-${newCourseId}"]`);
    runBrowser(['wait', '[data-testid="formula-editor-modal"]']);
    clickSelector('[data-testid="add-evaluation-btn"]');
    evalJs(`(() => {
      const setCode = (idx, val) => {
        const el = document.querySelector('[data-testid="eval-code-input-' + idx + '"]');
        el.value = val;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setCode(1, 'PC3');
      setCode(3, 'PC2');
    })()`);
    clickSelector('[data-testid="formula-mode-custom"]');
    fillSelector('[data-testid="custom-formula-input"]', '(DROP_LOWEST(PC1, PC2, PC3) * 0.4) + (FIN * 0.6)');
    assert.ok(
      evalJs('document.querySelector("[data-testid=\\"formula-validation-status\\"]").textContent').includes('Fórmula válida')
    );
    clickSelector('[data-testid="save-formula-evals-btn"]');

    // Enter real 0 in PC1 while others are null -> course becomes graded (0.00)
    evalJs(`(() => {
      const input = document.querySelector('[data-testid="score-input-${newCourseId}-PC1"]');
      input.value = '0';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(
      evalJs(`document.querySelector('[data-testid="course-avg-${newCourseId}"]').textContent`),
      '0.00',
      'Real 0 score must make course graded with 0.00 average'
    );

    // Now set PC2=15, PC3=15, FIN=20 => DROP_LOWEST(0,15,15)*0.4 + 20*0.6 = 15*0.4 + 12 = 18.00
    evalJs(`(() => {
      const setScore = (code, val) => {
        const input = document.querySelector('[data-testid="score-input-${newCourseId}-' + code + '"]');
        input.value = String(val);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setScore('PC2', 15);
      setScore('PC3', 15);
      setScore('FIN', 20);
    })()`);
    assert.equal(
      evalJs(`document.querySelector('[data-testid="course-avg-${newCourseId}"]').textContent`),
      '18.00',
      'Custom formula with DROP_LOWEST and real 0 should evaluate to 18.00'
    );
    const overallGpaAfter = evalJs('document.getElementById("overall-gpa").textContent');
    assert.notEqual(overallGpaAfter, '--');
    console.log('PASS [9/11] Course CRUD, custom formula DROP_LOWEST, 0 vs null & live PPG');

    // 10. Reload Persistence & Backup / Blank / Demo Reset
    runBrowser(['reload']);
    runBrowser(['wait', '--load', 'load']);
    runBrowser(['wait', '[data-testid="overview-greeting"]']);

    assert.equal(evalJs('document.getElementById("overview-greeting").textContent'), 'Hola de nuevo, María López.');
    assert.equal(evalJs('document.getElementById("brand-prefix").textContent'), 'MiCampus');
    assert.equal(evalJs('document.getElementById("milestone-name").textContent'), 'Sustentación Final');

    clickSelector('[data-testid="nav-tab-promedios"]');
    assert.equal(
      evalJs(`document.querySelector('[data-testid="course-avg-${newCourseId}"]').textContent`),
      '18.00'
    );
    clickSelector('[data-testid="nav-tab-finanzas"]');
    assert.ok(evalJs('document.getElementById("tx-list-container").innerText').includes('Libro Digital'));
    clickSelector('[data-testid="nav-tab-recursos"]');
    assert.ok(evalJs('document.getElementById("resources-grid").innerText').includes('MDN Docs'));
    clickSelector('[data-testid="nav-tab-tareas"]');
    assert.ok(evalJs('document.getElementById("full-task-list").innerText').includes('Tarea E2E'));
    clickSelector('[data-testid="nav-tab-estudio"]');
    assert.ok(evalJs('document.getElementById("study-sessions-list").innerText').includes('Repaso E2E'));

    // Regression: deleting a course with a linked study session updates session/breakdown to General
    clickSelector('[data-testid="open-manual-study-btn"]');
    runBrowser(['wait', '[data-testid="manual-study-form"]']);
    selectSelector('[data-testid="manual-study-course"]', newCourseId);
    fillSelector('[data-testid="manual-study-minutes"]', '20');
    fillSelector('[data-testid="manual-study-topic"]', 'Sesión Curso Eliminado');
    clickSelector('[data-testid="manual-study-save-btn"]');

    assert.ok(
      evalJs('document.getElementById("study-sessions-list").innerText').includes('Econometría E2E'),
      'Linked study session should display course name before deletion'
    );
    assert.ok(
      evalJs('document.getElementById("study-courses-breakdown-list").innerText').includes('Econometría E2E'),
      'Course breakdown should display course name before deletion'
    );

    clickSelector('[data-testid="nav-tab-promedios"]');
    clickSelector(`[data-testid="delete-course-${newCourseId}"]`);
    runBrowser(['wait', '[data-testid="modal-confirm-btn"]']);
    clickSelector('[data-testid="modal-confirm-btn"]');

    clickSelector('[data-testid="nav-tab-estudio"]');
    await sleep(150);
    const sessionsAfterCourseDelete = evalJs('document.getElementById("study-sessions-list").innerText');
    const breakdownAfterCourseDelete = evalJs('document.getElementById("study-courses-breakdown-list").innerText');
    assert.ok(
      sessionsAfterCourseDelete.includes('Sesión Curso Eliminado'),
      'Study session should remain after course deletion'
    );
    assert.ok(
      sessionsAfterCourseDelete.includes('General'),
      'Study session should remap to General after course deletion'
    );
    assert.equal(
      sessionsAfterCourseDelete.includes('Econometría E2E'),
      false,
      'Deleted course name must not remain in study sessions list'
    );
    assert.equal(
      breakdownAfterCourseDelete.includes('Econometría E2E'),
      false,
      'Deleted course name must not remain in study course breakdown'
    );

    // Test Export JSON, Blank Reset, and Demo Reset
    clickSelector('[data-testid="open-settings-btn"]');
    runBrowser(['wait', '[data-testid="export-json-btn"]']);
    clickSelector('[data-testid="export-json-btn"]');
    assert.ok(evalJs('document.getElementById("toast-container").innerText').includes('Respaldo JSON'));

    clickSelector('[data-testid="reset-blank-btn"]');
    runBrowser(['wait', '[data-testid="modal-confirm-btn"]']);
    clickSelector('[data-testid="modal-confirm-btn"]');
    clickSelector('[data-testid="nav-tab-inicio"]');
    assert.equal(evalJs('document.getElementById("stat-courses-count").textContent'), '0');
    assert.equal(evalJs('document.getElementById("overall-gpa").textContent'), '--');

    clickSelector('[data-testid="open-settings-btn"]');
    runBrowser(['wait', '[data-testid="reset-demo-btn"]']);
    clickSelector('[data-testid="reset-demo-btn"]');
    runBrowser(['wait', '[data-testid="modal-confirm-btn"]']);
    clickSelector('[data-testid="modal-confirm-btn"]');
    assert.equal(evalJs('document.getElementById("stat-courses-count").textContent'), '4');
    assertNoAuthorPii(evalJs('document.body.innerText'));
    console.log('PASS [10/11] Reload persistence, JSON export, blank reset & demo reset');

    // 11. Responsive Mobile Viewport (390x844) & Zero Console/Page Errors
    runBrowser(['set', 'viewport', '390', '844']);
    clickSelector('[data-testid="mobile-menu-toggle"]');
    assert.equal(evalJs('document.getElementById("app-sidebar").classList.contains("open")'), true);

    const tabs = ['inicio', 'calendario', 'tareas', 'estudio', 'finanzas', 'recursos', 'promedios'];
    for (const tab of tabs) {
      evalJs(`document.querySelector('[data-testid="nav-tab-${tab}"]').click()`);
      const overflow = evalJs(
        '({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })'
      );
      assert.ok(
        overflow.sw <= overflow.iw + 2,
        `Horizontal overflow on mobile tab "${tab}": scrollWidth=${overflow.sw} > innerWidth=${overflow.iw}`
      );
    }

    checkBrowserErrors('final');
    console.log('PASS [11/11] Responsive mobile 390x844 check & zero console/page errors');
    console.log('\n[E2E PASS] All 11 real-browser E2E suites passed.');
  } finally {
    runBrowser(['close'], { allowFail: true });
    stopProcessTree(previewProc);
  }
}

runE2E().catch((err) => {
  console.error('\n[E2E FAIL]', err);
  process.exitCode = 1;
});
