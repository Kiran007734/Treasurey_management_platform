# PowerShell setup script for FLOW platform local development

Write-Host "Setting up FLOW for local development..." -ForegroundColor Cyan

# 1. Check for Node.js
try {
    $nodeVersion = node --version
    Write-Host "Node.js detected: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "Node.js is not installed or not in PATH." -ForegroundColor Red
    exit 1
}

# 2. Check for .env file
if (-not (Test-Path ".env")) {
    Write-Host "Creating .env file from .env.example..." -ForegroundColor Yellow
    Copy-Item ".env.example" ".env"
    Write-Host "Please review .env before proceeding, ensuring DATABASE_URL is set." -ForegroundColor Yellow
}

# 3. Install dependencies
Write-Host "Installing NPM dependencies..." -ForegroundColor Cyan
npm install

# 4. Generate Prisma client
Write-Host "Generating Prisma client..." -ForegroundColor Cyan
npx prisma generate

# 5. Run Database Migrations
Write-Host "Running Prisma migrations..." -ForegroundColor Cyan
npx prisma migrate dev --name init

# 6. Run Database Seed
Write-Host "Seeding database with initial data..." -ForegroundColor Cyan
npx prisma db seed

# 7. Start the development server
Write-Host "Starting Next.js development server..." -ForegroundColor Cyan
Write-Host "The application will be available at http://localhost:3000" -ForegroundColor Green
npm run dev
