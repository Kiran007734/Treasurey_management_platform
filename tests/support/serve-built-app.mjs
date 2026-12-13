import { cp } from "node:fs/promises";
import { createRequire } from "node:module";

// Assemble the same static assets that the runtime stage of the Dockerfile copies.
await cp(".next/static", ".next/standalone/.next/static", { recursive: true });
await cp("public", ".next/standalone/public", { recursive: true });
createRequire(import.meta.url)("../../.next/standalone/server.js");
