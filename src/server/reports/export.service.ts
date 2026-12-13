import "server-only";

import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ReportExportPayload } from "./types";

function csvCell(value: string | number | null | undefined) {
  const raw = String(value ?? "");
  const normalized = /^\s*[=+@-]/.test(raw) && !/^-\d+\.\d{2}$/.test(raw) ? "'" + raw : raw;
  const quote = String.fromCharCode(34);
  return /[",\r]/.test(normalized) || normalized.includes(String.fromCharCode(10))
    ? quote + normalized.replaceAll(quote, quote + quote) + quote
    : normalized;
}

function pdfText(value: unknown) {
  return [...String(value ?? "").replaceAll("\u20b9", "INR ")]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code <= 126 ? character : " ";
    })
    .join("");
}

export function createCsvExport(payload: ReportExportPayload) {
  const columns = payload.rows.length
    ? [...new Set(payload.rows.flatMap((row) => Object.keys(row)))]
    : ["Date", "Reference", "Description", "Category", "Type", "Status", "Amount", "Event"];
  const lines = [
    csvCell(payload.title),
    ...payload.summary.map((item) => [item.label, item.value].map(csvCell).join(",")),
    "Generated," + payload.generatedAt.toISOString(),
    "",
    columns.map(csvCell).join(","),
    ...payload.rows.map((row) => columns.map((column) => csvCell(row[column])).join(",")),
  ];
  return lines.join(String.fromCharCode(10));
}

export async function createExcelExport(payload: ReportExportPayload) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "FLOW";
  workbook.created = payload.generatedAt;
  const summary = workbook.addWorksheet("Summary");
  summary.columns = [{ width: 30 }, { width: 22 }];
  summary.mergeCells("A1:B1");
  summary.getCell("A1").value = payload.title;
  summary.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF0C1533" } };
  summary.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F8F1" } };
  summary.addRow([]);
  payload.summary.forEach((item) => summary.addRow([item.label, item.value]));
  summary.getColumn(1).font = { bold: true };

  const transactions = workbook.addWorksheet("Data");
  const columns = payload.rows.length
    ? [...new Set(payload.rows.flatMap((row) => Object.keys(row)))]
    : ["Date", "Reference", "Description", "Category", "Type", "Status", "Amount", "Event"];
  transactions.columns = columns.map((column) => ({
    header: column,
    key: column,
    width: Math.max(15, Math.min(34, column.length + 10)),
  }));
  payload.rows.forEach((row) => transactions.addRow(row));
  if (columns.includes("Amount")) {
    const amounts = transactions.getColumn("Amount");
    amounts.eachCell((cell, index) => {
      if (index > 1 && /^-?\d{1,12}\.\d{2}$/.test(String(cell.value))) {
        cell.value = Number(cell.value);
        cell.numFmt = '"INR "0.00';
      }
    });
  }
  transactions.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  transactions.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0C1533" },
  };
  transactions.views = [{ state: "frozen", ySplit: 1 }];
  transactions.autoFilter = {
    from: "A1",
    to: String.fromCharCode(64 + Math.max(1, columns.length)) + "1",
  };
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function createPdfExport(payload: ReportExportPayload) {
  const document = await PDFDocument.create();
  const page = document.addPage([595.28, 841.89]);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.047, 0.082, 0.2);
  const emerald = rgb(0.125, 0.72, 0.52);

  page.drawRectangle({ x: 0, y: 790, width: 595.28, height: 51.89, color: navy });
  page.drawText("FLOW - CONFIDENTIAL FINANCIAL REPORT", {
    x: 38,
    y: 809,
    size: 10,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(pdfText(payload.organizationName), {
    x: 38,
    y: 772,
    size: 10,
    font: regular,
    color: rgb(0.36, 0.42, 0.52),
  });
  page.drawText(pdfText(payload.title), { x: 38, y: 738, size: 22, font: bold, color: navy });
  page.drawText("Generated " + payload.generatedAt.toLocaleDateString("en-IN"), {
    x: 38,
    y: 719,
    size: 9,
    font: regular,
    color: rgb(0.42, 0.47, 0.56),
  });

  let cursorY = 680;
  page.drawText("Executive metrics", { x: 38, y: cursorY, size: 12, font: bold, color: navy });
  cursorY -= 24;
  payload.summary.slice(0, 8).forEach((item, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 38 + column * 255;
    const y = cursorY - row * 47;
    page.drawRectangle({
      x,
      y: y - 9,
      width: 232,
      height: 38,
      color: rgb(0.96, 0.98, 0.99),
      borderColor: rgb(0.9, 0.92, 0.95),
      borderWidth: 0.5,
    });
    page.drawText(pdfText(item.label), {
      x: x + 10,
      y: y + 14,
      size: 8,
      font: regular,
      color: rgb(0.42, 0.47, 0.56),
    });
    page.drawText(pdfText(item.value), {
      x: x + 10,
      y: y + 2,
      size: 12,
      font: bold,
      color: emerald,
    });
  });

  cursorY -= Math.ceil(Math.min(payload.summary.length, 8) / 2) * 47 + 18;
  if (payload.narrative) {
    page.drawText("Executive insight", { x: 38, y: cursorY, size: 12, font: bold, color: navy });
    const words = pdfText(payload.narrative).split(" ");
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = (line + " " + word).trim();
      if (regular.widthOfTextAtSize(candidate, 9) > 510) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    lines
      .slice(0, 7)
      .forEach((lineText, index) =>
        page.drawText(lineText, {
          x: 38,
          y: cursorY - 19 - index * 13,
          size: 9,
          font: regular,
          color: rgb(0.25, 0.3, 0.38),
        }),
      );
  }

  page.drawText(pdfText(payload.watermarkText ?? "FLOW - Tenant-scoped - Export logged"), {
    x: 38,
    y: 28,
    size: 8,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });
  return document.save();
}
