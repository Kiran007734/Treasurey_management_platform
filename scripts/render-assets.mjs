import { cpSync, existsSync } from "node:fs";
for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  if (existsSync(file) || existsSync(".next/standalone/" + file))
    throw Error("Private env file in release tree");
}
for (const dir of ["public", ".next/static"])
  cpSync(dir, ".next/standalone/" + dir, { recursive: true });
