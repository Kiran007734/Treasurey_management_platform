const path = require("node:path");

const preload = path.resolve(__dirname, "tsx-userinfo.cjs");
const existingNodeOptions = process.env.NODE_OPTIONS?.trim();
// NODE_OPTIONS is parsed by Node itself, not by a shell. Quote preload paths
// so Windows workspace paths containing spaces are preserved as one value.
const preloadOption = `--require="${preload.replaceAll("\\", "/")}"`;

require(preload);

process.env.NODE_OPTIONS = [existingNodeOptions, preloadOption].filter(Boolean).join(" ");

import("../../node_modules/tsx/dist/cli.mjs").catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
