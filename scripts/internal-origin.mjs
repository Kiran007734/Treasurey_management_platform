// Compose and local launches keep their existing service names.
export function internalOrigin(fallback) {
  if (process.env.FLOW_RENDER_STAGING !== "true") return process.env.FLOW_INTERNAL_URL || fallback;
  const host = process.env.FLOW_WEB_HOST;
  if (process.env.FLOW_ENVIRONMENT !== "staging" || !host || !/^[a-z0-9-]+$/i.test(host))
    throw Error("Expected the Render internal web hostname");
  return "http://" + host + ":10001";
}
