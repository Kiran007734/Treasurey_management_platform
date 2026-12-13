import type { PrismaClientLike } from "@/server/db/client";

export type QueryArgs = Record<string, unknown>;
export type QueryDelegate = {
  findUnique(args: QueryArgs): Promise<unknown>;
  findFirst(args: QueryArgs): Promise<unknown>;
  findMany(args?: QueryArgs): Promise<unknown>;
  create(args: QueryArgs): Promise<unknown>;
  createMany(args: QueryArgs): Promise<{ count: number }>;
  update(args: QueryArgs): Promise<unknown>;
  updateMany?(args: QueryArgs): Promise<{ count: number }>;
  deleteMany?(args: QueryArgs): Promise<{ count: number }>;
  upsert?(args: QueryArgs): Promise<unknown>;
  delete?(args: QueryArgs): Promise<unknown>;
  count?(args?: QueryArgs): Promise<number>;
};

export function delegate(db: PrismaClientLike, model: string): QueryDelegate {
  const candidate = db[model];
  if (!candidate || typeof candidate !== "object") throw new Error(`Unknown Prisma delegate: ${model}`);
  return candidate as QueryDelegate;
}
