import assert from "node:assert/strict";
import test from "node:test";
import { assertDocumentJobReady, scanDisposition } from "../../src/server/documents/receipt-pipeline.service";

test("a scanner must return an explicit boolean verdict", () => {
  for (const response of [null, {}, { infected: "false" }, { infected: 0 }, { error: "timeout" }]) {
    assert.throws(() => scanDisposition(response));
  }
  assert.equal(scanDisposition({ infected: false }), "APPROVED");
  assert.equal(scanDisposition({ infected: true }), "QUARANTINED");
});

test("downstream processing requires an approved scan and cannot reopen quarantine", () => {
  for (const type of ["OCR", "AI_ANALYSIS"]) {
    assert.throws(() => assertDocumentJobReady(type, "SCANNING"));
    assert.throws(() => assertDocumentJobReady(type, "QUARANTINED"));
    assert.doesNotThrow(() => assertDocumentJobReady(type, "APPROVED"));
  }
  assert.throws(() => assertDocumentJobReady("VIRUS_SCAN", "QUARANTINED"));
  assert.doesNotThrow(() => assertDocumentJobReady("VIRUS_SCAN", "SCANNING"));
});
