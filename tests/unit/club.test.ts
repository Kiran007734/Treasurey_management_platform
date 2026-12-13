import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { validateFile } from "../../src/server/club/evidence";
import { validateTransactionInput } from "../../src/server/treasury/financial-validation";

test("club receipts check both JPEG extensions and decoded pixels", async () => {
  const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: "white" } })
    .jpeg()
    .toBuffer();
  for (const ext of ["jpg", "JPEG"]) await validateFile("invoice." + ext, "image/jpeg", bytes);
  await assert.rejects(validateFile("invoice.png", "image/png", bytes));
  await assert.rejects(validateFile("invoice.jpeg", "image/png", bytes));
});
test("club receipts reject empty, oversized and invalid paths", async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.alloc(10000001), Buffer.from("invalid")])
    await assert.rejects(validateFile("bill.pdf", "application/pdf", bytes));
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  await validateFile("receipt.pdf", "application/pdf", bytes);
  await assert.rejects(validateFile("../receipt.pdf", "application/pdf", bytes));
});
test("collection reference requires collection type and private file identifiers", () => {
  const id = crypto.randomUUID();
  const t = {
    accountId: id,
    type: "MEMBERSHIP_COLLECTION",
    dueId: id,
    amount: "2.50",
    category: "Dues",
    referenceNumber: "R001",
    description: "Class dues",
    transactionDate: new Date(),
  };
  assert.equal(validateTransactionInput(t).dueId, id);
  assert.throws(() => validateTransactionInput({ ...t, type: "INCOME" }));
  assert.throws(() => validateTransactionInput({ ...t, evidenceIds: Array(6).fill(id) }));
  assert.throws(() =>
    validateTransactionInput({
      ...t,
      attachments: [{ fileUrl: "https://example.invalid/", fileType: "image/png", fileSize: 20 }],
    }),
  );
});
