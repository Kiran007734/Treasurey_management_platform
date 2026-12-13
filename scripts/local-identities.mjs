import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "@playwright/test";
import { once } from "node:events";

async function main() {
  let input = "";
  for await (const part of process.stdin) input += part;
  const entries = JSON.parse(input.replace(/^\uFEFF/, ""));
  const roles = ["platform-admin","club-admin","treasurer","president","secretary","faculty-coordinator","member"];
  const suffix = entries[0].email.split(".")[1]?.split("@")[0];
  if (!/^[a-f0-9]{32}$/.test(suffix)) throw new Error();
  const accounts = entries.map(entry => {
    const role = entry.email.split(".")[0];
    if (!roles.includes(role) || entry.email !== role + "." + suffix + "@flow.localhost.invalid" || entry.password.length < 32) throw new Error();
    return { ...entry, role };
  });
  if (process.argv[2] === "login" && accounts.length === 1) {
    const account = accounts[0];
    const browser = await chromium.launch({headless:false});
    try {
      const page = await browser.newPage();
      const response = await page.goto("http://localhost:3000/login/" + account.role);
      if (!response?.ok() || new URL(page.url()).origin !== "http://localhost:3000") throw new Error();
      await page.locator('input[type="email"]').fill(account.email);
      await page.locator('input[type="password"]').fill(account.password);
      console.log("Submit sign-in in Chromium. Complete email verification and MFA when prompted.");
      await once(browser, "disconnected");
    } finally { await browser.close(); }
    return;
  }
  if (process.argv[2] === "verify") {
    const { verifyLocalPortals } = await import("./verify-local-portals.mjs");
    return verifyLocalPortals(accounts);
  }
  if (process.argv[2] !== "provision" || new Set(accounts.map(a => a.role)).size !== 7 || accounts.length !== 7) throw new Error();
  dotenv.config({quiet:true});
  const url = new URL(process.env.DATABASE_URL);
  if (!["localhost","127.0.0.1","[::1]"].includes(url.hostname) || url.pathname !== "/flow_treasury_dev") throw new Error();
  const db = new PrismaClient();
  try {
    const slug = "local-acceptance-" + suffix;
    const existing = await db.organization.findUnique({where:{slug}});
    if (existing) {
      for (const account of accounts) {
        const user = await db.user.findUniqueOrThrow({where:{email:account.email}});
        if (account.role === "platform-admin") {
          await db.platformAdminGrant.findFirstOrThrow({where:{userId:user.id,revokedAt:null}});
        } else await db.membership.findFirstOrThrow({where:{userId:user.id,organizationId:existing.id,role:account.role.toUpperCase().replaceAll("-","_"),status:"ACTIVE"}});
      }
      console.log("Verified seven existing local fixture assignments."); return;
    }
    const passwords = await Promise.all(accounts.map(a => hashPassword(a.password)));
    await db.$transaction(async tx => {
      const org = await tx.organization.create({data:{name:"Local FLOW acceptance",slug,institution:"Local development",contactEmail:accounts[1].email,status:"ACTIVE"}});
      for (const [index, account] of accounts.entries()) {
        const user = await tx.user.create({data:{email:account.email,name:"Local " + account.role,twoFactorEnabled:["platform-admin","president","treasurer","faculty-coordinator"].includes(account.role)}});
        await tx.authAccount.create({data:{providerId:"credential",accountId:user.id,userId:user.id,password:passwords[index]}});
        if (account.role === "platform-admin") await tx.platformAdminGrant.create({data:{userId:user.id}});
        else await tx.membership.create({data:{userId:user.id,organizationId:org.id,role:account.role.toUpperCase().replaceAll("-","_")}});
      }
    });
    console.log("Created seven local test accounts. Email verification and MFA use the normal sign-in flow.");
  } finally { await db.$disconnect(); }
}
main().catch(() => {console.error("Local identity operation failed. Verify the local development database or web service.");process.exitCode=1;});
