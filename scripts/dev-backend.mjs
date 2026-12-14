import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const backend = fileURLToPath(new URL('../backend/', import.meta.url));
const python = path.join(
  backend,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);

if (!existsSync(python)) {
  console.error('Backend virtual environment missing. Follow the setup steps in README.md.');
  process.exit(1);
}

const migration = spawnSync(python, ['-m', 'alembic', 'upgrade', 'head'], {
  cwd: backend, stdio: 'inherit',
});
if (migration.status !== 0) process.exit(migration.status ?? 1);

const server = spawn(
  python,
  ['-m', 'uvicorn', 'app.main:app', '--reload', ...process.argv.slice(2)],
  { cwd: backend, stdio: 'inherit' },
);

server.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal));
}
