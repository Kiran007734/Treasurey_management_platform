type SecretInput = { name: string; value?: string; developmentFallback: string; environment?: string };

const productionSecretNames = [
  "BETTER_AUTH_SECRET",
  "CSRF_SECRET",
  "STORAGE_SIGNING_SECRET",
  "AUDIT_SIGNING_KEY",
  "INTEGRATION_ENCRYPTION_KEY",
  "FLOW_WORKER_SECRET",
] as const;

/** Readiness must fail before a production request reaches a secret-dependent path. */
export function securitySecretsReady(environment: Record<string, string | undefined> = process.env) {
  return productionSecretNames.every((name) => {
    const value = (environment[name] ?? "").trim();
    return value.length >= 32 && !/replace-with|generate-a-unique|your[-_ ]|change[-_ ]|example/i.test(value);
  });
}

/** Development fallbacks are never acceptable in a production process. */
export function resolveRuntimeSecret({ name, value, developmentFallback, environment = process.env.NODE_ENV }: SecretInput) {
  const configured = value?.trim();
  if (configured) return configured;
  if (environment === "production") throw new Error(`${name} must be configured in production.`);
  return developmentFallback;
}

export function csrfSigningSecret() {
  return resolveRuntimeSecret({ name: "CSRF_SECRET", value: process.env.CSRF_SECRET, developmentFallback: "development-only-csrf-secret" });
}

export function integrationEncryptionKey() {
  return resolveRuntimeSecret({ name: "INTEGRATION_ENCRYPTION_KEY", value: process.env.INTEGRATION_ENCRYPTION_KEY, developmentFallback: "development-integration-key" });
}

export function storageSigningSecret() {
  return resolveRuntimeSecret({ name: "STORAGE_SIGNING_SECRET", value: process.env.STORAGE_SIGNING_SECRET, developmentFallback: "development-storage-secret" });
}

export function auditSigningKey() {
  // Preserve the existing unhashed-development behavior while ensuring a
  // production audit chain cannot be created or verified without a key.
  return resolveRuntimeSecret({ name: "AUDIT_SIGNING_KEY", value: process.env.AUDIT_SIGNING_KEY, developmentFallback: "" });
}
