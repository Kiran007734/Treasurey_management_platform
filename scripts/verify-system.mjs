import { execSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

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

function check(name, test) {
  process.stdout.write(`Checking ${name}... `);
  try {
    const result = test();
    console.log(`${colors.green}OK${result ? ` (${result})` : ''}${colors.reset}`);
    return true;
  } catch (error) {
    console.log(`${colors.red}FAILED${colors.reset}`);
    console.log(`${colors.yellow}  -> ${error.message}${colors.reset}`);
    hasErrors = true;
    return false;
  }
}

// 1. Node.js Environment
check('Node.js version', () => {
  const version = process.version;
  const major = parseInt(version.slice(1).split('.')[0], 10);
  if (major < 18) throw new Error(`Node.js v18+ required, found ${version}`);
  return version;
});

// 2. Dependencies
check('NPM dependencies', () => {
  if (!existsSync(path.join(rootDir, 'node_modules'))) {
    throw new Error('node_modules not found. Run npm install.');
  }
  return 'installed';
});

// 3. Environment Variables
check('Environment configuration (.env)', () => {
  if (!existsSync(path.join(rootDir, '.env'))) {
    throw new Error('.env file missing. Run setup scripts or copy .env.example.');
  }
  const envContent = readFileSync(path.join(rootDir, '.env'), 'utf-8');
  if (!envContent.includes('DATABASE_URL=')) throw new Error('DATABASE_URL is missing in .env');
  return 'configured';
});

// 4. Prisma Client
check('Prisma Client', () => {
  if (!existsSync(path.join(rootDir, 'node_modules', '@prisma', 'client'))) {
    throw new Error('Prisma client not generated. Run npm run db:generate.');
  }
  return 'generated';
});

// 5. Database Connection (via Prisma)
check('Database connection', () => {
  try {
    execSync('npx prisma db execute --stdin --url="$DATABASE_URL"', { 
      input: 'SELECT 1;', 
      stdio: 'pipe', 
      cwd: rootDir,
      env: { ...process.env, ...require('dotenv').config({ path: path.join(rootDir, '.env') }).parsed }
    });
    return 'connected';
  } catch (error) {
    throw new Error('Could not connect to database. Ensure PostgreSQL is running and DATABASE_URL is correct.');
  }
});

// 6. Prisma Migrations
check('Database schema (Migrations)', () => {
  try {
    execSync('npx prisma migrate status', { 
      stdio: 'pipe', 
      cwd: rootDir,
      env: { ...process.env, ...require('dotenv').config({ path: path.join(rootDir, '.env') }).parsed }
    });
    return 'up to date';
  } catch (error) {
    throw new Error('Database schema is out of sync. Run npm run db:migrate.');
  }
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
