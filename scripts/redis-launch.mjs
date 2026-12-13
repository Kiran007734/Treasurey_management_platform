import { basename, join } from "node:path";
import { existsSync } from "node:fs";

export function redisLaunch(port, persistent) {
  const root = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "FlowTreasuryLocal", "bin");
  const garnet = root && join(root, "garnet", "net10.0", "GarnetServer.exe");
  const executable = process.env.REDIS_SERVER_BIN || (garnet && existsSync(garnet) ? garnet : "redis-server");
  const args = ["--bind", "127.0.0.1", "--port", String(port)];
  const env = { ...process.env };
  if (basename(executable).toLowerCase() === "garnetserver.exe") {
    if (root && existsSync(join(root, "dotnet", "dotnet.exe"))) env.DOTNET_ROOT = join(root, "dotnet");
    args.push("--memory","64m","--page","1m","--index","8m");
  } else args.push("--protected-mode","yes","--appendonly",persistent ? "yes" : "no");
  return { executable, args, env };
}
