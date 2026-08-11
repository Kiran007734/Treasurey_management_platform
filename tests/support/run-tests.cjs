const path = require("node:path");

const preload = path.resolve(__dirname, "tsx-userinfo.cjs");
const existingNodeOptions = process.env.NODE_OPTIONS?.trim();
const preloadOption = `--require=${preload}`;

require(preload);

process.env.NODE_OPTIONS = [existingNodeOptions, preloadOption].filter(Boolean).join(" ");

import("../../node_modules/tsx/dist/cli.mjs").catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
