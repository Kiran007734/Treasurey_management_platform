import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "postgresql://flow:flow@localhost:5432/flow?schema=public",
    directUrl: process.env.DIRECT_URL ?? "postgresql://flow:flow@localhost:5432/flow?schema=public",
  },
});
