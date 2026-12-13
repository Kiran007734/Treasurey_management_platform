import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { getPermissionsForRole } from "../src/server/permissions/rbac";
import { loginPortals } from "../src/server/auth/portals";
const read = (f: string) => readFileSync(f, "utf8");
const raw = read("src/server/auth/dashboard-access.ts").match(
  /pageRules\s*=\s*(\{[^]*?\})\s*as const/,
)![1];
const rules = JSON.parse(raw.replace(/^\s*(\w+):/gm, '"$1":').replace(/,\s*}/, "}")) as Record<
  string,
  string
>;
const roles = loginPortals.map((p) => p.role);
const codes = ["PA", "CA", "T", "P", "S", "F", "M"];
const lines = [
  "# FLOW routes and permissions",
  "",
  "Run node --import tsx scripts/route-inventory.ts to refresh this source inventory. See frontend acceptance for runtime checks.",
  "",
  roles.map((r, i) => codes[i] + " = " + r.replaceAll("_", " ")).join(", "),
  "",
  "Club scope requires active server-selected membership. Own records are limited to the signed-in member. Platform requires a grant and MFA. A session may have no active club. Alternatives use / and additional requirements use +. These are entry guards. Ownership, record state, approval level, action-specific permissions, step-up, CSRF and MFA can narrow access further.",
  "",
  "## Navigation",
  "",
];
const nav = read("src/components/flow/Sidebar.tsx");
for (const [i, role] of roles.entries()) {
  const piece =
    role === "PLATFORM_ADMIN"
      ? nav.split("const platformNavigation")[1].split("export function")[0]
      : nav.split(role + ":")[1].split(/\n\s*[A-Z_]+:|\n};/)[0];
  lines.push(
    "- " +
      role +
      " - " +
      Array.from(
        piece.matchAll(/\[\s*"([^"]+)",\s*"[^"]+",\s*"(\/[^"]+)"/g),
        (m) => m[1] + " (" + m[2] + ")",
      ).join(", ") +
      ". Login via /login/" +
      loginPortals[i].slug +
      " to " +
      loginPortals[i].destination,
  );
}
lines.push(
  "",
  "Profile and club notifications use the shared shell. Ledger, journals and accounts use Accounting. Platform health appears in Overview.",
  "",
  "## Pages and handlers",
  "",
  "| Route | Method | Role | Permission or condition | Scope | Redirect or denial |",
  "|---|---|---|---|---|---|",
);
const add = (
  path: string,
  method: string,
  role: string,
  condition: string,
  scope: string,
  deny: string,
) =>
  lines.push(
    ["", " \x60" + path + "\x60", method, role, condition, scope, deny, ""].join(" | ").trim(),
  );
function allowed(groups: string[][], secretary = true) {
  return roles
    .map((r, i) =>
      i &&
      (secretary || r !== "SECRETARY") &&
      groups.every((g) =>
        g.some((p) => p === "session" || getPermissionsForRole(r).some((v) => v === p)),
      )
        ? codes[i]
        : "",
    )
    .filter(Boolean)
    .join(", ");
}
const files = readdirSync("src/app", { recursive: true, encoding: "utf8" })
  .map((x) => x.replaceAll("\\", "/"))
  .filter((x) => /(^|\/)(page\.tsx|route\.ts)$/.test(x))
  .sort();
for (const f of files) {
  const url = "/" + f.replace(/\(auth\)\//, "").replace(/\/?(?:page\.tsx|route\.ts)$/, ""),
    src = read("src/app/" + f);
  if (f.endsWith("page.tsx")) {
    if (url.startsWith("/dashboard")) {
      const k = url
        .slice(11)
        .replace("/[id]", "")
        .replace(/^dashboard$/, "");
      const groups = rules[k].split(" ").map((g) => g.split("|"));
      add(
        url,
        "page",
        allowed(groups, k !== "dues"),
        groups.map((g) => g.join(" / ")).join(" + ") + (k === "dues" ? " except S" : ""),
        "Club",
        url === "/dashboard/dashboard" ? "/dashboard" : "Sign in, selection, MFA or unavailable",
      );
    } else if (url.startsWith("/admin/"))
      add(url, "page", "PA", "Grant + MFA", "Platform", "Sign in, MFA or unavailable");
    else if (url === "/login/[portal]")
      for (const p of loginPortals)
        add(
          "/login/" + p.slug,
          "page",
          "Any",
          "Public sign-in",
          "Public",
          "Session to /auth/continue",
        );
    else if (
      url.startsWith("/onboarding") ||
      ["/auth/continue", "/auth/workspaces", "/auth/two-factor"].includes(url)
    )
      add(url, "page", "Signed in", "Session", "Personal", "Sign in or workspace resolution");
    else
      add(
        url,
        "page",
        "Any",
        "Public entry, challenges require valid state",
        "Public",
        url === "/login"
          ? "/sign-in"
          : url === "/signup"
            ? "/sign-up"
            : "Invalid state rejected by auth",
      );
    continue;
  }
  const handlers = Array.from(
    src.matchAll(/export\s+(?:(?:async )?function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g),
  );
  if (!handlers.length) console.warn("Review handler", url);
  for (const [i, h] of handlers.entries()) {
    const op = h[1],
      body = src.slice(h.index, handlers[i + 1]?.index);
    const step = body.match(/stepUpAction:\s*"([^"]+)"/)?.[1];
    const platform = Array.from(
      body.matchAll(/requirePlatformAdmin\(\s*request,\s*"([^"]+)"/g),
      (m) => m[1],
    );
    if (url === "/api/workspace-settings") {
      add(url, op, allowed([]), "Own profile or settings:update for club", "Selected membership", "401/403");
    } else if (url === "/api/reports/exports") {
      add(url, op, allowed([["reports:export"]]), "reports:export + step-up", "Club and requester", "401/403 or scoped absence");
    } else if (platform.length)
      add(url, op, "PA", platform.join(" + ") + (step ? " + step-up" : ""), "Platform", "401/403");
    else if (body.includes("requireApiContext(")) {
      const groups: string[][] = [];
      for (const match of body.matchAll(/requireApiContext\(([^)]*)\)/g)) {
        const p = match[1].match(/permission:\s*"([^"]+)"/)?.[1];
        if (p) groups.push([p]);
        const any = match[1].match(/anyPermissions:\s*\[([^\]]+)/)?.[1];
        if (any) groups.push(Array.from(any.matchAll(/"([^"]+)"/g), (m) => m[1]));
      }
      if (url === "/api/transactions/[id]" && op === "PATCH")
        groups.push([
          "transactions:create",
          "transactions:reverse",
          "transactions:reconcile",
          "transactions:approve",
        ]);
      if (url === "/api/members" && op === "PATCH") groups.push(["roles:assign", "members:remove"]);
      if (url === "/api/accounting" && op === "GET") groups.push(["transactions:view"]);
      const due = url === "/api/dues" && op === "GET";
      add(
        url,
        op,
        allowed(groups, !due),
        (groups.map((g) => g.join(" / ")).join(" + ") || "Active membership") +
          (due ? " except S" : "") +
          (step ? " + step-up" : ""),
        "Club",
        "401/403 or scoped absence",
      );
    } else if (body.includes("requireAuthSession(") || body.includes("listUserWorkspaceOptions("))
      add(url, op, "Signed in", "Session and handler checks", "Personal", "401/403");
    else if (url === "/api/jobs/operations") add(url, op, "Monitor", "Monitor authorization", "Aggregate only", "401");
    else if (url.startsWith("/api/jobs/"))
      add(url, op, "Service", "Worker authorization", "Service", "401");
    else if (url === "/api/auth/[...all]")
      add(
        url,
        op,
        "Varies",
        "Better Auth and registration endpoints",
        "Personal",
        "Endpoint validation",
      );
    else if (["/api", "/api/health", "/api/health/live", "/api/health/readiness"].includes(url))
      add(url, op, "Any", "Public status", "Public", "Service status");
    else add(url, op, "Review", "See handler", "Conditional", "Handler-specific");
  }
}
lines.push(
  "",
  "## Fallback routes",
  "",
  "Unknown login slugs use not-found. Signed-out requests outside the public list first redirect to sign-in. Signed-in unknown pages and denied workspace pages render Page unavailable. A streamed response may carry HTTP 200 with not-found markup. Server errors use the shared error boundary. Dashboard and admin transitions have loading fallbacks.",
  "",
);
writeFileSync("docs/FRONTEND_ROUTES.md", lines.join("\n"));
console.log(
  files.filter((f) => f.endsWith("page.tsx")).length,
  "pages",
  files.filter((f) => f.endsWith("route.ts")).length,
  "route files",
  lines.filter((l) => /^\| .*?\| (POST|GET|PATCH|DELETE|PUT) /.test(l)).length,
  "HTTP methods",
);
