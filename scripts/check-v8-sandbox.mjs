import fs from 'node:fs';
import path from 'node:path';

const MAX_MODULE_BYTES = 1048576; // 1 MiB
const TGCLOUD_DIR = path.resolve(process.cwd(), 'tgcloud');

const FORBIDDEN_PATTERNS = [
  { name: 'node-builtin-import', re: /\bfrom\s+['"]node:/ },
  { name: 'worker-threads', re: /\bworker_threads\b/ },
  { name: 'forbidden-fs-path', re: /\bfrom\s+['"](?:fs|path|child_process|os|http|https|net|tls|stream)['"]/ },
  { name: 'setTimeout-global', re: /\b(?:setTimeout|setInterval|queueMicrotask)\s*\(/ },
  { name: 'Buffer-global', re: /\bBuffer\.(?:from|alloc|concat|byteLength)\s*\(/ },
  { name: 'URL-global', re: /\bnew\s+URL(?:SearchParams)?\s*\(/ },
  { name: 'AbortController-global', re: /\bnew\s+AbortController\s*\(/ },
  { name: 'structuredClone-global', re: /\bstructuredClone\s*\(/ },
  { name: 'process-env', re: /\bprocess\.env\b/ },
  { name: 'dynamic-import', re: /\bimport\s*\(/ },
];

const SCHEMA_FORBIDDEN_PATTERNS = [
  { name: 'sqlite-references', re: /\.references\s*\(/ },
  { name: 'sqlite-foreignKey', re: /\bforeignKey\s*\(/ },
];

/**
 * Recursively collects JavaScript files from a directory.
 */
export function scanDirectory(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const nested of scanDirectory(full)) results.push(nested);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Validates one bundled tgcloud module against V8 isolate limits.
 */
export function checkModule(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const bytes = Buffer.byteLength(raw, 'utf8');
  const rel = path.relative(process.cwd(), filePath).replace(/\\/g, '/');
  const violations = [];

  if (bytes >= MAX_MODULE_BYTES) {
    violations.push(`${rel}: size ${bytes} bytes >= 1 MiB limit`);
  }

  const code = stripComments(raw);
  const codeWithoutDeadBufferHelper = code.replace(
    /function\s+lowerToBuffer\s*\([^)]*\)\s*\{[\s\S]*?\n\}/g,
    'function lowerToBuffer() { throw new Error("Buffer unsupported in V8"); }'
  );
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(codeWithoutDeadBufferHelper)) {
      violations.push(`${rel}: forbidden V8 pattern (${rule.name})`);
    }
  }

  if (rel.endsWith('schema.js')) {
    for (const rule of SCHEMA_FORBIDDEN_PATTERNS) {
      if (rule.re.test(code)) {
        violations.push(`${rel}: forbidden SQLite FK pattern (${rule.name})`);
      }
    }
  }

  return { rel, bytes, violations };
}

const files = scanDirectory(TGCLOUD_DIR);
if (files.length === 0) {
  console.error('[check-v8-sandbox] No compiled JS files found in tgcloud/. Run npm run build:tgcloud first.');
  process.exit(1);
}

const allViolations = [];
let maxBytes = 0;
for (const f of files) {
  const report = checkModule(f);
  if (report.bytes > maxBytes) maxBytes = report.bytes;
  for (const v of report.violations) allViolations.push(v);
}

if (allViolations.length > 0) {
  console.error(`[check-v8-sandbox] FAILED (${allViolations.length} violations):`);
  for (const v of allViolations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(`[check-v8-sandbox] PASS: ${files.length} modules verified, max module size = ${maxBytes} bytes (< ${MAX_MODULE_BYTES}).`);
