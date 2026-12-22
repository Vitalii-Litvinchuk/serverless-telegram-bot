import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.resolve(process.cwd(), 'src');
const FORBIDDEN_ARRAY_METHOD_RE = /\.(filter|map|reduce|flatMap|sort|slice)\s*\(/g;
const STRING_SAFE_SLICE_RE =
  /(?:raw|str|text|token|iso|hex|arg|msg|err|val|key|id|date|version|code|prefix|suffix|locale|title|input|desc|query|data|part|name|label|header|url|line|trimmed|rawText|value|normalized|cleaned|file|returnPath|bodyBlock|slicedBody)\s*\.\s*slice\s*\(|\.trim\(\)\.slice\s*\(|\)\s*\?\?\s*''\)\s*\.\s*slice\s*\(/i;
const REQUIRED_NODELINQ_MODULES = [
  'src/core/summarize-fx-history.atom.ts',
  'src/shell/orm/nodelinq-orm.adapter.ts',
  'src/shell/orm/fx-repo.adapter.ts',
  'src/shell/fx-providers.adapter.ts',
  'src/miniapp/state/fx.store.ts',
];

function isTsSourceFile(name) {
  return (name.endsWith('.ts') || name.endsWith('.tsx')) && !name.endsWith('.d.ts');
}

export function collectSourceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectSourceFiles(full));
    else if (entry.isFile() && isTsSourceFile(entry.name)) files.push(full);
  }
  return files;
}

function isAllowedStringSlice(method, line) {
  if (line.includes('nodelinq-allow-string')) return true;
  if (method !== 'slice') return false;
  return STRING_SAFE_SLICE_RE.test(line) || /\.toISOString\(\)\.slice\(/.test(line);
}

function scanFileLines(rel, clean) {
  const found = [];
  const lines = clean.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    FORBIDDEN_ARRAY_METHOD_RE.lastIndex = 0;
    let match = FORBIDDEN_ARRAY_METHOD_RE.exec(line);
    while (match !== null) {
      if (!isAllowedStringSlice(match[1], line)) {
        found.push(`${rel}:${i + 1} raw .${match[1]}() forbidden (DR-006): ${line.trim()}`);
      }
      match = FORBIDDEN_ARRAY_METHOD_RE.exec(line);
    }
  }
  return found;
}

function checkRequiredImport(rel, raw) {
  if (!REQUIRED_NODELINQ_MODULES.includes(rel)) return [];
  const ok = ['@nodelinq/core/bridge', '@nodelinq/async', '.$', 'asyncFromBatches', 'async$'].some((k) => raw.includes(k));
  return ok ? [] : [`${rel}: required module does not use @nodelinq/core/bridge or @nodelinq/async (DR-006)`];
}

export function auditNodelinqDiscipline() {
  const files = collectSourceFiles(SRC_DIR);
  const violations = [];
  for (const filePath of files) {
    const rel = path.relative(process.cwd(), filePath).replace(/\\/g, '/');
    if (rel.includes('/shims/')) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    const clean = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    violations.push(...scanFileLines(rel, clean), ...checkRequiredImport(rel, raw));
  }
  return { fileCount: files.length, violations };
}

const result = auditNodelinqDiscipline();
if (result.violations.length > 0) {
  console.error(`[check-nodelinq-usage] FAILED (${result.violations.length} violations):`);
  for (const v of result.violations) console.error(`  - ${v}`);
  process.exit(1);
}
console.log(`[check-nodelinq-usage] PASS: ${result.fileCount} source files strictly obey @nodelinq DR-006.`);
