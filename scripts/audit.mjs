// `npm audit` for CI: fails on any high or critical advisory, except the
// ones listed in ALLOWED below. Each exception must say why it is safe and
// when to remove it. Run with: npm run audit
import { execSync } from 'node:child_process';

const ALLOWED = {
  // effect <= 3.22.0: ReDoS in Schema.TemplateLiteral.
  // Pulled in only by prisma -> @prisma/config, which uses it to read
  // prisma.config.js when a Prisma CLI command runs. No user input reaches it.
  // Prisma 7.10.1 pins effect@3.20.0, and npm overrides don't take effect.
  // Remove when a Prisma 7.x release ships effect >= 3.22.1.
  'GHSA-7589-6fvf-x4pw': 'effect via @prisma/config (CLI-time only)',
};

const BLOCKING = new Set(['high', 'critical']);

let raw;
try {
  // A fixed command string (no user input), so running it via the shell is safe.
  raw = execSync('npm audit --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch (err) {
  raw = err.stdout; // npm audit exits non-zero when it finds anything
}

const report = JSON.parse(raw);
if (report.error) {
  console.error('npm audit failed to run:', report.error.summary ?? report.error);
  process.exit(1);
}

const problems = [];
const allowedSeen = new Set();
for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vuln.via) {
    if (typeof via !== 'object') continue; // just points at another package
    const id = via.url?.split('/').pop();
    if (!BLOCKING.has(via.severity)) continue;
    if (ALLOWED[id]) {
      allowedSeen.add(id);
      continue;
    }
    problems.push(`${via.severity.toUpperCase()} ${pkg}: ${via.title} (${via.url})`);
  }
}

for (const id of allowedSeen) console.log(`Allowed by exception: ${id} (${ALLOWED[id]})`);
for (const id of Object.keys(ALLOWED)) {
  if (!allowedSeen.has(id)) console.log(`Note: exception ${id} is no longer needed; remove it.`);
}

if (problems.length) {
  console.error(`\n${problems.length} high/critical issue(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('npm audit: no high or critical issues (apart from listed exceptions).');
