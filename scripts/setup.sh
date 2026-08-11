#!/bin/bash
# Bash setup script for FLOW platform local development

echo -e "\033[0;36mSetting up FLOW for local development...\033[0m"

# 1. Check for Node.js
if command -v node >/dev/null 2>&1; then
    echo -e "\033[0;32mNode.js detected: $(node --version)\033[0m"
else
    echo -e "\033[0;31mNode.js is not installed or not in PATH.\033[0m"
    exit 1
fi

# 2. Check for .env file
if [ ! -f .env ]; then
    echo -e "\033[0;33mCreating .env file from .env.example...\033[0m"
    cp .env.example .env
    echo -e "\033[0;33mPlease review .env before proceeding, ensuring DATABASE_URL is set.\033[0m"
fi

# 3. Install dependencies
echo -e "\033[0;36mInstalling NPM dependencies...\033[0m"
npm install

# 4. Generate Prisma client
echo -e "\033[0;36mGenerating Prisma client...\033[0m"
npx prisma generate

# 5. Run Database Migrations
echo -e "\033[0;36mRunning Prisma migrations...\033[0m"
npx prisma migrate dev --name init

# 6. Run Database Seed
echo -e "\033[0;36mSeeding database with initial data...\033[0m"
npx prisma db seed

# 7. Start the development server
echo -e "\033[0;36mStarting Next.js development server...\033[0m"
echo -e "\033[0;32mThe application will be available at http://localhost:3000\033[0m"
npm run dev
