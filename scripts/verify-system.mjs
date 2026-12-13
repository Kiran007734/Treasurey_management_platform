import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(rootDir, '.env') });

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m'
};

console.log(`${colors.cyan}==========================================`);
console.log(`FLOW Platform - System Verification`);
console.log(`==========================================${colors.reset}\n`);

let hasErrors = false;

async function check(name, test) {
  process.stdout.write(`Checking ${name}... `);
  try {
    const result = await test();
    console.log(`${colors.green}OK${result ? ` (${result})` : ''}${colors.reset}`);
    return true;
  } catch {
    console.log(`${colors.red}FAILED${colors.reset}`);
    console.log(`${colors.yellow}  -> Check failed. Verify the local setup for this check; sensitive connection details are omitted.${colors.reset}`);
    hasErrors = true;
    return false;
  }
}

// 1. Node.js Environment
await check('Node.js version', () => {
  const version = process.version;
  const major = parseInt(version.slice(1).split('.')[0], 10);
  if (major < 18) throw new Error(`Node.js v18+ required, found ${version}`);
  return version;
});

// 2. Dependencies
await check('NPM dependencies', () => {
  if (!existsSync(path.join(rootDir, 'node_modules'))) {
    throw new Error('node_modules not found. Run npm install.');
  }
  return 'installed';
});

// 3. Environment Variables
await check('Environment configuration (.env)', () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing.');
  if (!process.env.DIRECT_URL) throw new Error('DIRECT_URL is missing.');
  return existsSync(path.join(rootDir, '.env')) ? 'configured' : 'configured from process environment';
});

// 4. Prisma Client
await check('Prisma Client', () => {
  if (!existsSync(path.join(rootDir, 'node_modules', '@prisma', 'client'))) {
    throw new Error('Prisma client not generated. Run npm run db:generate.');
  }
  return 'generated';
});

// 5. Database Connection (via Prisma)
await check('Database connection', async () => {
  const client = new PrismaClient();
  try {
    await client.$queryRaw`SELECT 1`;
    return 'connected';
  } finally {
    await client.$disconnect();
  }
});

// 6. Prisma Migrations
await check('Database schema (Migrations)', () => {
  const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'status'], {
    cwd: rootDir,
    env: process.env,
    stdio: 'ignore',
  });
  return 'up to date';
});

console.log(`\n${colors.cyan}==========================================${colors.reset}`);
if (hasErrors) {
  console.log(`${colors.red}Verification failed. Please fix the errors above.${colors.reset}`);
  process.exit(1);
} else {
  console.log(`${colors.green}All checks passed! The system is ready for development.${colors.reset}`);
  console.log(`Run ${colors.yellow}npm run dev${colors.reset} to start the server.`);
  process.exit(0);
}
