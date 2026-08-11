export type MetricName = "request_latency_ms" | "request_errors" | "queue_depth" | "job_failures" | "webhook_failures" | "storage_bytes" | "email_deliveries" | "security_denials" | "ai_forecast_error";
export type MetricSample = { name: MetricName; value: number; labels?: Record<string, string>; recordedAt: Date };

export function metricSample(name: MetricName, value: number, labels?: Record<string, string>, recordedAt = new Date()): MetricSample {
  if (!Number.isFinite(value)) throw new Error("Metric value must be finite.");
  return { name, value, labels, recordedAt };
}

export function summarizeMetrics(samples: MetricSample[]) {
  return Object.fromEntries([...new Set(samples.map((sample) => sample.name))].map((name) => {
    const values = samples.filter((sample) => sample.name === name).map((sample) => sample.value);
    return [name, { count: values.length, average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0, maximum: values.length ? Math.max(...values) : 0 }];
  }));
}

export function readinessStatus(input: Record<string, boolean>) {
  const checks = Object.values(input);
  return { ready: checks.every(Boolean), checks: input };
}
