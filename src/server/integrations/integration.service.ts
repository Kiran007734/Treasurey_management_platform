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

export function redactIntegrationConfig(configuration: Record<string, unknown>) {
  const secretKeys = new Set(["token", "accessToken", "refreshToken", "clientSecret", "apiKey", "webhookSecret"]);
  return Object.fromEntries(Object.entries(configuration).map(([key, value]) => [key, secretKeys.has(key) ? "[redacted]" : value]));
}

export function canIntegrationPerform(provider: IntegrationProvider, capability: IntegrationCapability) {
  return integrationCapabilities[provider].includes(capability);
}
