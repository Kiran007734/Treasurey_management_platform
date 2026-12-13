import ts from "typescript";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { posix as path } from "node:path";
const seen = new Set(),
  rows = [];
function inspect(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  function visit(n) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      const key = n.moduleSpecifier?.text;
      if (key?.startsWith("@/") || key?.startsWith(".")) {
        const base = key.startsWith("@/")
          ? "src/" + key.slice(2)
          : path.join(path.dirname(file), key);
        const child = [base + ".tsx", base + "/index.tsx"].find(existsSync);
        if (child) inspect(child);
      }
    }
    if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) {
      const tag = n.tagName.getText();
      const props = n.attributes.properties.map((x) => x.name?.getText());
      if (
        [
          "button",
          "a",
          "Link",
          "input",
          "select",
          "textarea",
          "summary",
          "form",
          "motion.form",
          "motion.button",
        ].includes(tag)
      ) {
        const loc = source.getLineAndCharacterOfPosition(n.getStart());
        const wired = props.some((p) =>
          [
            "onClick",
            "onChange",
            "onSubmit",
            "href",
            "action",
            "value",
            "defaultValue",
            "name",
            "ref",
          ].includes(p),
        );
        const implicit =
          tag === "summary" ||
          (tag.endsWith("button") &&
            !n.attributes.properties.some(
              (p) => p.name?.getText() === "type" && p.initializer?.text !== "submit",
            ) &&
            !!ts.findAncestor(
              n,
              (ancestor) =>
                ts.isJsxElement(ancestor) &&
                ["form", "motion.form"].includes(ancestor.openingElement.tagName.getText()),
            ));
        rows.push([
          file,
          loc.line + 1,
          loc.character + 1,
          tag,
          wired ? "explicit" : implicit ? "native" : "review",
          props.filter(Boolean).join(" "),
        ]);
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(source);
}
for (const file of readdirSync("src/app", { recursive: true }).sort())
  if (/(^|[\\/])(page|layout|error|not-found|loading)\.tsx$/.test(file))
    inspect("src/app/" + file.replaceAll("\\", "/"));
writeFileSync(
  "docs/FRONTEND_CONTROLS.csv",
  ["file,line,column,element,wiring,props", ...rows.map((r) => r.join(","))].join("\n") + "\n",
);
console.log(
  rows.length,
  Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r[3])).map(([k, v]) => [k, v.length]),
  ),
);
for (const [f, l, , t, status] of rows) if (status === "review") console.log(f, l, t);
