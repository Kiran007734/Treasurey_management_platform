import { hashPassword } from "better-auth/crypto";

// Reproduce an existing Better Auth credential in the disposable PostgreSQL cluster.
export async function legacyIdentity(db, email, password, emailVerified) {
  const user = await db.user.create({ data: { email, name: "Local fixture", emailVerified } });
  await db.authAccount.create({
    data: {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await hashPassword(password),
    },
  });
  return user;
}
