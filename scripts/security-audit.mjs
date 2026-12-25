import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'tests', '.git', 'coverage']);
const EXCLUDED_REL_PATHS = new Set(['scripts/security-audit.mjs', 'package-lock.json']);
const TEXT_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.html',
  '.css',
  '.json',
  '.md',
  '.example',
  '.txt'
]);

const OPTIONAL_ROOT_FILES = ['index.html', 'README.md'];
const REQUIRED_ROOT_FILES = ['package.json', 'vite.config.js', '.env.example'];

function buildRules() {
  // Construct patterns dynamically so this audit script does not self-flag.
  const skPrefix = ['s', 'k', '-'].join('');
  const ghpPrefix = ['g', 'h', 'p', '_'].join('');
  const ghPatPrefix = ['g', 'i', 't', 'h', 'u', 'b', '_', 'p', 'a', 't', '_'].join('');
  const aizaPrefix = ['A', 'I', 'z', 'a'].join('');
  const akiaPrefix = ['A', 'K', 'I', 'A'].join('');
  const beginKey = ['-----', 'BEGIN ', '[A-Z ]*', 'PRIVATE KEY', '-----'].join('');

  const piiName1 = ['j', 'o', 'a', 'q', 'u', '[ií]', 'n'].join('');
  const piiName2 = ['h', 'e', 'n', 'r', '[ií]', 'q', 'u', 'e', 'z'].join('');
  const piiUni = ['\\b', 'u', 'r', 'p', '\\b'].join('');
  const piiUniDomain = ['u', 'r', 'p', '\\.', 'e', 'd', 'u', '\\.', 'p', 'e'].join('');
  const piiProf1 = ['c', 'a', 's', 'a', 's', '\\s+', 'q', 'u', 'i', 's', 'p', 'e'].join('');
  const piiProf2 = ['r', 'o', 's', 'a', 's', '\\s+', 'l', 'o', 'p', 'e', 'z'].join('');
  const piiProf3 = ['m', 'a', 'y', 'o', 'r', 'i', 'a', '\\s+', 'd', 'e', '\\s+', 'l', 'a', '\\s+', 'c', 'r', 'u', 'z'].join('');
  const piiProf4 = ['m', 'o', 'n', 't', 'e', 'n', 'e', 'g', 'r', 'o', '\\s+', 'g', 'a', 'r', 'c', '[ií]', 'a'].join('');
  const piiRoom1 = ['\\b', 'd', '-', '2', '0', '8', '\\b'].join('');
  const piiRoom2 = ['\\b', 'd', '-', '3', '1', '2', '\\b'].join('');
  const piiRoom3 = ['\\b', '3', '4', '-', '3', '0', '2', '\\b'].join('');

  const jsEval = ['\\b', 'e', 'v', 'a', 'l', '\\s*', '\\('].join('');
  const jsNewFn = ['n', 'e', 'w', '\\s+', 'F', 'u', 'n', 'c', 't', 'i', 'o', 'n', '\\s*', '\\('].join('');
  const jsDocWrite = ['d', 'o', 'c', 'u', 'm', 'e', 'n', 't', '\\.', 'w', 'r', 'i', 't', 'e', '\\s*', '\\('].join('');
  const jsUri = ['h', 'r', 'e', 'f', '\\s*=', '\\s*["\']\\s*', 'j', 'a', 'v', 'a', 's', 'c', 'r', 'i', 'p', 't', ':'].join('');
  const domInnerHtml = ['\\.', 'i', 'n', 'n', 'e', 'r', 'H', 'T', 'M', 'L', '\\s*', '='].join('');
  const domOuterHtml = ['\\.', 'o', 'u', 't', 'e', 'r', 'H', 'T', 'M', 'L', '\\s*', '='].join('');
  const domInsertAdj = ['\\.', 'i', 'n', 's', 'e', 'r', 't', 'A', 'd', 'j', 'a', 'c', 'e', 'n', 't', 'H', 'T', 'M', 'L', '\\s*', '\\('].join('');

  return [
    {
      category: 'Secret / API Key',
      regex: new RegExp(`(?:${skPrefix}[A-Za-z0-9]{16,}|${ghpPrefix}[A-Za-z0-9]{20,}|${ghPatPrefix}[A-Za-z0-9_]{20,}|${aizaPrefix}[A-Za-z0-9_-]{20,}|${akiaPrefix}[A-Z0-9]{16})`, 'g')
    },
    {
      category: 'Private Key Material',
      regex: new RegExp(beginKey, 'g')
    },
    {
      category: 'Hardcoded Credential',
      regex: new RegExp(`(?:password|passwd|api_?key|secret_?key|auth_?token)\\s*[:=]\\s*["'][^"'\\s]{6,}["']`, 'gi')
    },
    {
      category: 'Author / Institution PII',
      regex: new RegExp(`(?:${piiName1}|${piiName2}|${piiUni}|${piiUniDomain}|${piiProf1}|${piiProf2}|${piiProf3}|${piiProf4}|${piiRoom1}|${piiRoom2}|${piiRoom3})`, 'gi')
    },
    {
      category: 'Dangerous JS Sink',
      regex: new RegExp(`(?:${jsEval}|${jsNewFn}|${jsDocWrite}|${jsUri})`, 'gi')
    },
    {
      category: 'Unsafe DOM HTML Sink',
      srcOnly: true,
      regex: new RegExp(`(?:${domInnerHtml}|${domOuterHtml}|${domInsertAdj})`, 'g')
    }
  ];
}

function collectFiles(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) return collected;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    const relPath = path.relative(ROOT_DIR, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      collectFiles(fullPath, collected);
    } else if (entry.isFile()) {
      if (EXCLUDED_REL_PATHS.has(relPath)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (TEXT_EXTENSIONS.has(ext) || entry.name === '.env.example') {
        collected.push({ fullPath, relPath });
      }
    }
  }
  return collected;
}

function checkUnsafeTargetBlank(content, relPath) {
  const findings = [];
  const targetAttrRe = /target\s*=\s*["']_blank["']/gi;
  let match;
  while ((match = targetAttrRe.exec(content)) !== null) {
    const startIdx = Math.max(0, content.lastIndexOf('<', match.index));
    const endIdx = content.indexOf('>', match.index);
    const tagSnippet = content.slice(startIdx, endIdx === -1 ? match.index + 160 : endIdx + 1);

    const hasNoopener = /\brel\s*=\s*["'][^"']*\bnoopener\b[^"']*["']/i.test(tagSnippet);
    const hasNoreferrer = /\brel\s*=\s*["'][^"']*\bnoreferrer\b[^"']*["']/i.test(tagSnippet);

    if (!hasNoopener || !hasNoreferrer) {
      const line = content.slice(0, match.index).split('\n').length;
      findings.push({
        file: relPath,
        line,
        category: 'Unsafe target="_blank"',
        detail: 'target="_blank" must include rel="noopener noreferrer"'
      });
    }
  }

  if (relPath.startsWith('src/')) {
    const progTargetRe = new RegExp(
      `(?:target\\s*:\\s*["']_blank["']|\\.target\\s*(?<![=!])=\\s*["']_blank["'])`,
      'gi'
    );
    while ((match = progTargetRe.exec(content)) !== null) {
      const windowStart = Math.max(0, match.index - 200);
      const windowEnd = Math.min(content.length, match.index + 240);
      const nearby = content.slice(windowStart, windowEnd);
      const hasNoopener = /\bnoopener\b/i.test(nearby);

      if (!hasNoopener) {
        const line = content.slice(0, match.index).split('\n').length;
        findings.push({
          file: relPath,
          line,
          category: 'Unsafe Programmatic target="_blank"',
          detail: 'Programmatic target="_blank" in src/ must include noopener (note: sanitize.js enforces noopener noreferrer for el("a", ...))'
        });
      }
    }
  }

  return findings;
}

function runAudit() {
  const targets = [];
  const skippedOptional = [];

  collectFiles(path.join(ROOT_DIR, 'src'), targets);

  for (const rel of REQUIRED_ROOT_FILES) {
    const fullPath = path.join(ROOT_DIR, rel);
    if (fs.existsSync(fullPath)) {
      targets.push({ fullPath, relPath: rel });
    } else {
      console.error(`[FAIL] Missing required file: ${rel}`);
      process.exitCode = 1;
      return;
    }
  }

  for (const rel of OPTIONAL_ROOT_FILES) {
    const fullPath = path.join(ROOT_DIR, rel);
    if (fs.existsSync(fullPath)) {
      targets.push({ fullPath, relPath: rel });
    } else {
      skippedOptional.push(rel);
    }
  }

  const rules = buildRules();
  const findings = [];

  for (const target of targets) {
    const content = fs.readFileSync(target.fullPath, 'utf8');
    const lines = content.split('\n');

    for (const rule of rules) {
      if (rule.srcOnly && !target.relPath.startsWith('src/')) continue;
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(content)) !== null) {
        const line = content.slice(0, match.index).split('\n').length;
        const snippet = (lines[line - 1] || '').trim().slice(0, 120);
        findings.push({
          file: target.relPath,
          line,
          category: rule.category,
          detail: `Matched "${match[0]}" in: ${snippet}`
        });
      }
    }

    findings.push(...checkUnsafeTargetBlank(content, target.relPath));
  }

  console.log(`Security & Privacy Audit scanned ${targets.length} file(s).`);
  if (skippedOptional.length > 0) {
    console.log(`Skipped optional files not yet created: ${skippedOptional.join(', ')}`);
  }

  if (findings.length > 0) {
    console.error(`\n[FAIL] Found ${findings.length} security/privacy issue(s):`);
    for (const f of findings) {
      console.error(`  - [${f.category}] ${f.file}:${f.line} -> ${f.detail}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log('[PASS] Zero secrets, zero PII, zero dangerous sinks, and zero unsafe target="_blank" links.');
}

runAudit();
