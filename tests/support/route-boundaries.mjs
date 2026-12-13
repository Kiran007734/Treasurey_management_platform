import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

// Always use the loopback server created by the disposable PostgreSQL harness.
export async function verifyBoundaries({ origin, stage, provision, organizationId }) {
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  const matrix = (await readFile("docs/FRONTEND_ROUTES.md", "utf8"))
    .split("\n")
    .filter((line) => line.startsWith("|  `"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((s) => s.trim().replaceAll("`", "")),
    );
  let pages = 0,
    api = 0,
    denied = 0;
  const failures = [];
  const check = async (url, method, actor) => {
    stage(method + " " + url);
    const send = () =>
      fetch(origin + url.replace("[id]", randomUUID()), {
        method,
        headers: actor ? { cookie: actor.cookie } : {},
        redirect: "manual",
      });
    let res = await send();
    if (res.status === 429) {
      await res.body.cancel();
      await sleep(61000);
      res = await send();
    }
    return res;
  };
  const member = await provision("MEMBER", organizationId);
  const secretary = await provision("SECRETARY", organizationId);
  for (const [url, method, roles, , scope] of matrix) {
    if (scope === "Public" || roles === "Varies") continue;
    const page = method === "page";
    const res = await check(url, page ? "GET" : method);
    const ok = page
      ? res.status === 307 && new URL(res.headers.get("location"), origin).pathname === "/sign-in"
      : [401, 403].includes(res.status);
    if (!ok) failures.push([method, url, res.status]);
    else if (page) pages++;
    else api++;
    await res.body?.cancel();
    if (!page || !["Club", "Platform"].includes(scope)) continue;
    const actor = !roles.split(", ").includes("M")
      ? member
      : !roles.split(", ").includes("S")
        ? secretary
        : null;
    if (!actor) continue;
    const blocked = await check(url, "GET", actor);
    const html = await blocked.text();
    if (blocked.status === 404 || html.includes("NEXT_HTTP_ERROR_FALLBACK;404")) denied++;
    else failures.push(["role", url, blocked.status]);
  }
  console.log(
    "Boundary checks passed",
    pages,
    "signed-out pages",
    api,
    "signed-out methods",
    denied,
    "signed-in denials",
  );
  if (failures.length) console.log("Unexpected boundaries", JSON.stringify(failures));
  assert.equal(failures.length, 0);
  assert.ok(pages > 35 && api > 100 && denied > 20);
}
