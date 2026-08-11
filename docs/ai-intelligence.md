# FLOW financial intelligence

FLOW’s intelligence subsystem is asynchronous, explainable, and tenant scoped. It never approves, pays, reverses, reallocates, or reconciles funds without an authorized human decision.

## Available APIs

- `/api/ai/query` and `/api/ai/search` answer constrained natural-language financial questions against the active organization’s records and return filters, structured records, links, and evidence.
- `/api/ai/anomalies` finds unusual amounts and possible same-day duplicates; `/api/ai/fraud` adds receipt/reference reuse, round-number, velocity, and related-activity signals.
- `/api/ai/categorize` returns a suggested category, alternatives, confidence, explanation, and model version.
- `/api/ai/reconciliation` scores bank-line candidates by amount, date, reference, merchant, and description. It returns exact/fuzzy/partial suggestions only.
- `/api/ai/forecast` returns a 7–365 day expected curve, upper/lower scenarios, liquidity risk, confidence, and budget-burn recommendation.
- `/api/ai/recommendations`, `/api/ai/executive-summary`, and `/api/ai/insights` produce evidence-backed recommendations and persist accept/dismiss feedback for model monitoring.
- `/api/ai/model-health` reports acceptance/accuracy signals by model version. `/api/ai/institution` is platform-admin-only cross-organization aggregation.

## AI governance

Each persisted insight has a model version, confidence, evidence IDs, severity, generated timestamp, and human acceptance/dismissal state. The vector-search primitive rejects all records outside the caller’s organization before ranking; any hosted embedding/vector/LLM provider must preserve this filter server-side and must not receive unrelated tenant data.

The current rules and forecast models are deterministic baselines. OCR, embeddings, anomaly models, and LLM retrieval are pluggable provider boundaries—not hidden autonomous action. Before enabling a hosted model, define its data-processing boundary, retention, model version, prompt version, evaluation set, drift thresholds, and human review workflow.
