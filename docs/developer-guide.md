# Developer guide

Use strict TypeScript and absolute `@/` imports. Keep server components data-oriented; use client components only for interaction and cache behavior. Put Zod validation in `schemas/`, business rules in `services/`, database access in repositories, and presentation in components.

Before opening a change, run `npm run typecheck`, `npm run lint`, and `npm run db:validate`. Do not mutate or delete financial records to correct mistakes; use a reversal workflow and an audit record.
