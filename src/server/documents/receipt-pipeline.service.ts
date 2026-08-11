import type { JobDraft } from "@/server/jobs/job.service";

export type ReceiptExtraction = { merchant?: string; amount?: string; date?: string; taxAmount?: string; invoiceNumber?: string; paymentMethod?: string; gstNumber?: string; address?: string; categorySuggestions?: Array<{ category: string; confidence: number }>; rawText?: string; boundingBoxes?: Array<{ text: string; x: number; y: number; width: number; height: number }>; confidence: number; modelVersion?: string };
export type ReceiptProcessingStatus = "UPLOADED" | "VALIDATING" | "SCANNING" | "OCR_QUEUED" | "EXTRACTED" | "MATCHED" | "REVIEW_REQUIRED" | "COMPLETED" | "REJECTED";

export function createReceiptPipelineJobs(input: { organizationId: string; documentId: string }) {
  const base = { organizationId: input.organizationId, payload: { documentId: input.documentId } };
  return [
    { ...base, type: "VIRUS_SCAN" as const, priority: "HIGH" as const },
    { ...base, type: "OCR" as const, priority: "NORMAL" as const },
    { ...base, type: "AI_ANALYSIS" as const, priority: "NORMAL" as const },
  ] satisfies JobDraft[];
}

export function extractionStatus(confidence: number, threshold = 0.82): ReceiptProcessingStatus {
  if (confidence < threshold) return "REVIEW_REQUIRED";
  return "EXTRACTED";
}
