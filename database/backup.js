'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { config, validateConfig } = require('../src/config/env');

function resolveMysqldumpBinary() {
  if (process.env.MYSQLDUMP_PATH && fs.existsSync(process.env.MYSQLDUMP_PATH)) {
    return process.env.MYSQLDUMP_PATH;
  }
  const winCandidates = [
    'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysqldump.exe',
    'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe'
  ];
  for (const candidate of winCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'mysqldump';
}

function timestampSlug() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    now.getFullYear() +
    pad(now.getMonth() + 1) +
    pad(now.getDate()) +
    '_' +
    pad(now.getHours()) +
    pad(now.getMinutes()) +
    pad(now.getSeconds())
  );
}

async function runBackup() {
  validateConfig();

  const backupDir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const outFile = path.join(backupDir, `${config.db.database}_${timestampSlug()}.sql`);
  const dumpBin = resolveMysqldumpBinary();

  const args = [
    `--host=${config.db.host}`,
    `--port=${config.db.port}`,
    `--user=${config.db.user}`,
    '--single-transaction',
    '--routines',
    '--triggers',
    '--default-character-set=utf8mb4',
    config.db.database
  ];

  const outStream = fs.createWriteStream(outFile, { encoding: 'utf8' });

  await new Promise((resolve, reject) => {
    const child = spawn(dumpBin, args, {
      env: { ...process.env, MYSQL_PWD: config.db.password },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stderr = '';
    child.stdout.pipe(outStream);
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      outStream.end(() => {
        if (code !== 0) {
          if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
          reject(new Error(`mysqldump exited with code ${code}: ${stderr.trim()}`));
        } else {
          resolve();
        }
      });
    });
  });

  const stat = fs.statSync(outFile);
  console.log(`Database backup created: ${outFile} (${stat.size} bytes)`);
  return outFile;
}

if (require.main === module) {
  runBackup().catch((err) => {
    console.error('Backup failed:', err.message);
    process.exit(1);
  });
}

module.exports = { runBackup };
