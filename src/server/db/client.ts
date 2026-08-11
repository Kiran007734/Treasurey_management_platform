type PrismaClientLike = { $transaction<T>(callback: (client: PrismaClientLike) => Promise<T>): Promise<T>; [key: string]: unknown };
let client: PrismaClientLike | undefined;

/** Lazy Prisma client boundary. It keeps connection creation on the server and is safe for hot reload. */
export function getDb(): PrismaClientLike {
  if (!client) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PrismaClient } = require("@prisma/client") as { PrismaClient: new () => PrismaClientLike };
    client = new PrismaClient();
  }
  return client;
}

export async function withDb<T>(callback: (db: PrismaClientLike) => Promise<T>) {
  return callback(getDb());
}

export async function withDbTransaction<T>(callback: (db: PrismaClientLike) => Promise<T>) {
  return getDb().$transaction(callback);
}

export type { PrismaClientLike };
