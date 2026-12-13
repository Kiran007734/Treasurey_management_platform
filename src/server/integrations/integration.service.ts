import type { IntegrationProvider } from "@prisma/client";

export type IntegrationCapability = "REPORT_UPLOAD" | "DOCUMENT_SYNC" | "BUDGET_SYNC" | "TRANSACTION_EXPORT" | "ANALYTICS_EXPORT" | "NOTIFICATIONS";
export const integrationCapabilities: Record<IntegrationProvider, IntegrationCapability[]> = {
  GOOGLE_DRIVE: ["REPORT_UPLOAD", "DOCUMENT_SYNC"],
  GOOGLE_SHEETS: ["BUDGET_SYNC", "TRANSACTION_EXPORT", "ANALYTICS_EXPORT"],
  SLACK: ["NOTIFICATIONS"],
  DISCORD: ["NOTIFICATIONS"],
  MICROSOFT_TEAMS: ["NOTIFICATIONS"],
  RESEND: ["NOTIFICATIONS"],
  BANK_API: ["TRANSACTION_EXPORT"],
  ACCOUNTING_API: ["TRANSACTION_EXPORT", "ANALYTICS_EXPORT"],
  PAYMENT_GATEWAY: ["TRANSACTION_EXPORT"],
};

const sensitiveConfigurationKey = /token|secret|password|credential|authorization|cookie|api[-_]?key|private[-_]?key|access[-_]?key|refresh[-_]?key|^key$/i;

export const integrationValidationPendingMessage = "Provider credentials are stored securely, but this deployment has not validated the provider connection.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSensitiveIntegrationConfigurationKey(key: string) {
  return sensitiveConfigurationKey.test(key);
}

/** Configuration is returned to browsers, so provider secrets belong only in the encrypted credentials field. */
export function hasSensitiveIntegrationConfiguration(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSensitiveIntegrationConfiguration);
  if (!isRecord(value)) return false;
  return Object.entries(value).some(([key, item]) => isSensitiveIntegrationConfigurationKey(key) || hasSensitiveIntegrationConfiguration(item));
}

export function redactIntegrationConfig(configuration: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(configuration).map(([key, value]) => {
    if (isSensitiveIntegrationConfigurationKey(key)) return [key, "[redacted]"];
    if (Array.isArray(value)) return [key, value.map((item) => isRecord(item) ? redactIntegrationConfig(item) : item)];
    return [key, isRecord(value) ? redactIntegrationConfig(value) : value];
  }));
}

/** Only a provider adapter that has completed validation may set CONNECTED. */
export function pendingIntegrationConnectionState(hasCredentials: boolean) {
  return {
    status: "CONNECTING" as const,
    lastError: hasCredentials
      ? integrationValidationPendingMessage
      : "Provider credentials are required before connection validation can begin.",
  };
}

export function canIntegrationPerform(provider: IntegrationProvider, capability: IntegrationCapability) {
  return integrationCapabilities[provider].includes(capability);
}
