"""Validate locally against Render's published schema. No Blueprint is uploaded."""
import json
import pathlib
import urllib.request

import jsonschema
import yaml

root = pathlib.Path(__file__).resolve().parents[1]
with urllib.request.urlopen("https://render.com/schema/render.yaml.json", timeout=20) as response:
    schema = json.load(response)
blueprint = yaml.safe_load((root / "render.yaml").read_text(encoding="utf8"))
errors = list(jsonschema.Draft202012Validator(schema).iter_errors(blueprint))
if errors:
    raise SystemExit("Invalid Blueprint at " + ", ".join(e.json_path for e in errors))
print("PASS Render JSON schema")


def check(condition, description):
    if not condition:
        raise SystemExit("Failed " + description)


db, = blueprint["databases"]
services = {s["name"]: s for s in blueprint["services"]}
web, = [s for s in services.values() if s["type"] == "web"]
kv, = [s for s in services.values() if s["type"] == "keyvalue"]
workers = [s for s in services.values() if s["type"] == "worker"]
check(len(services) == len(blueprint["services"]) == 4 and len(workers) == 2, "topology")
check(all(s["region"] == db["region"] for s in services.values()), "private region")
check(kv["ipAllowList"] == db["ipAllowList"] == [], "private data")
check(db["databaseName"] == "flow_staging", "database name")
check(blueprint["previews"]["generation"] == "off", "previews")
check(web["healthCheckPath"] == "/api/health/live", "health")
check(web["preDeployCommand"] == "node scripts/render-migrate.mjs", "migration owner")
scripts = json.loads((root / "package.json").read_text())["scripts"]
check(scripts["build"] == "next build" and scripts["db:generate"] == "prisma generate", "build scripts")
check((root / "prisma/schema.prisma").is_file() and (root / "prisma/migrations").is_dir(), "schema")
check((root / "src/app/api/health/live/route.ts").is_file(), "probe")
for service in [web, *workers]:
    check(service["autoDeployTrigger"] == "off", "auto deploy")
    check(service["startCommand"].startswith("node scripts/"), "service start")
    for field in ("buildCommand", "preDeployCommand", "startCommand"):
        for word in service.get(field, "").split():
            if word.startswith("scripts/"):
                check((root / word).is_file(), word)
    env = {e["key"]: e for e in service["envVars"]}
    check(len(env) == len(service["envVars"]), "duplicate variable")
    check(env["FLOW_ENVIRONMENT"]["value"] == "staging", "environment")
    if service == web:
        for key in ["DATABASE_URL", "DIRECT_URL"]:
            check(env[key]["fromDatabase"] == {"name": db["name"], "property": "connectionString"}, key)
        check(env["REDIS_URL"]["fromService"] == {"type":"keyvalue", "name":kv["name"], "property":"connectionString"}, "Key Value")
    else:
        check("preDeployCommand" not in service and "DATABASE_URL" not in env, "worker scope")
        check(env["FLOW_WEB_HOST"]["fromService"] == {"type":"web","name":web["name"],"property":"host"}, "internal host")
        secret = {"node scripts/worker.mjs":"FLOW_WORKER_SECRET","node scripts/operations.mjs":"FLOW_MONITOR_SECRET"}[service["startCommand"]]
        check(env[secret]["fromService"] == {"type":"web","name":web["name"],"envVarKey":secret}, "shared credential")
    for key, spec in env.items():
        if key.endswith(("_SECRET", "_KEY", "_ID", "_URL", "_EMAIL")):
            check("value" not in spec, "no inline credential or endpoint")
print("PASS five resources, private references, command paths and staging safeguards")
