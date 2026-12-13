// Only operator-approved DNS names may receive signed club events.
// Deployment egress policy must also constrain resolved addresses.
export function allowedWebhook(raw: string, hosts = process.env.FLOW_WEBHOOK_HOSTS ?? "") {
  try {
    const url = new URL(raw);
    const host = url.hostname;
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      !url.hash && !url.search && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) &&
      !/\.(localhost|local|internal)$/.test(host) &&
      hosts.split(",").some(item => item.trim().toLowerCase() === host);
  } catch {
    return false;
  }
}
