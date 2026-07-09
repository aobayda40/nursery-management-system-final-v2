/**
 * Reusable export utilities for the Reports module.
 *
 * `toCsv` is fully implemented and dependency-free.
 * `toExcelBuffer` uses exceljs to produce a real .xlsx workbook.
 * `toPdfBuffer` uses pdfkit to produce a formatted PDF document.
 */

import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`${feature} export is not implemented yet`);
    this.name = "NotImplementedError";
  }
}

/** Generic tabular shape shared by all export formats. */
export interface ExportTable {
  headers: string[];
  rows: (string | number | null)[][];
}

/**
 * Neutralize spreadsheet formula injection.
 *
 * Spreadsheet apps (Excel, Google Sheets, LibreOffice) treat cell values that
 * start with =, +, -, @, tab, or carriage-return as formula/command starters.
 * Prefixing the value with an apostrophe is the OWASP-recommended defence: it
 * signals a literal string to the application and survives round-tripping.
 *
 * Numbers are never prefixed — only string values that begin with a dangerous
 * character need protection. Headers are also sanitized because a malicious
 * supplier name or location could end up in a header.
 */
function sanitizeForSpreadsheet(value: string | number | null): string | number | null {
  if (typeof value !== "string") return value;
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function csvEscape(value: string | number | null): string {
  const safe = sanitizeForSpreadsheet(value);
  const str = safe == null ? "" : String(safe);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Serializes a table to CSV text. Ready for use by any report today. */
export function toCsv(table: ExportTable): string {
  const lines = [
    table.headers.map(csvEscape).join(","),
    ...table.rows.map((row) => row.map(csvEscape).join(",")),
  ];
  return lines.join("\n");
}

/** Creates a real .xlsx workbook using exceljs and returns the buffer. */
export async function toExcelBuffer(
  table: ExportTable,
  sheetName = "Report",
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Rosemary Nursery";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName);

  // Header row — bold with a subtle fill
  sheet.addRow(table.headers);
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FF1F3A2F" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFD6E8D8" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };
  headerRow.commit();

  // Data rows — sanitize to prevent formula injection
  for (const row of table.rows) {
    sheet.addRow(
      row.map((v) => {
        const safe = sanitizeForSpreadsheet(v);
        return safe == null ? "" : safe;
      }),
    );
  }

  // Auto-fit column widths (approximate)
  sheet.columns.forEach((col) => {
    let maxLen = 10;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const len = cell.value ? String(cell.value).length : 0;
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(maxLen + 4, 60);
  });

  // Freeze header row
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/** Creates a formatted PDF table using pdfkit and returns the buffer. */
export function toPdfBuffer(
  table: ExportTable,
  title: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 30,
      size: "A4",
      layout: table.headers.length > 6 ? "landscape" : "portrait",
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const colCount = table.headers.length;
    const colWidth = pageWidth / colCount;
    const rowHeight = 18;
    const headerHeight = 22;

    // ── Title ────────────────────────────────────────────────────────────────
    doc
      .fontSize(16)
      .fillColor("#1F3A2F")
      .text(title, { align: "center" });

    doc
      .fontSize(9)
      .fillColor("#666666")
      .text(
        `Generated: ${new Date().toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })}`,
        { align: "center" },
      );

    doc.moveDown(0.8);

    // ── Table helper ─────────────────────────────────────────────────────────
    function drawRow(
      cells: (string | number | null)[],
      y: number,
      height: number,
      bgColor: string,
      fontColor: string,
      bold: boolean,
    ) {
      // Background
      doc
        .rect(doc.page.margins.left, y, pageWidth, height)
        .fill(bgColor);

      // Text
      cells.forEach((cell, i) => {
        const x = doc.page.margins.left + i * colWidth + 3;
        doc
          .font(bold ? "Helvetica-Bold" : "Helvetica")
          .fontSize(bold ? 8 : 7.5)
          .fillColor(fontColor)
          .text(cell == null ? "" : String(cell), x, y + (height - 8) / 2, {
            width: colWidth - 6,
            lineBreak: false,
            ellipsis: true,
          });
      });

      // Border
      doc
        .rect(doc.page.margins.left, y, pageWidth, height)
        .stroke("#CCCCCC");
    }

    let curY = doc.y;

    // Header row
    drawRow(
      table.headers,
      curY,
      headerHeight,
      "#D6E8D8",
      "#1F3A2F",
      true,
    );
    curY += headerHeight;

    // Data rows (with page break support)
    table.rows.forEach((row, idx) => {
      // Page break?
      if (curY + rowHeight > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        curY = doc.page.margins.top;
        // Re-draw header on new page
        drawRow(
          table.headers,
          curY,
          headerHeight,
          "#D6E8D8",
          "#1F3A2F",
          true,
        );
        curY += headerHeight;
      }

      const bg = idx % 2 === 0 ? "#FFFFFF" : "#F5FAF6";
      drawRow(row, curY, rowHeight, bg, "#333333", false);
      curY += rowHeight;
    });

    // Row count footer
    doc
      .moveDown(0.5)
      .fontSize(8)
      .fillColor("#888888")
      .text(`Total rows: ${table.rows.length}`, {
        align: "right",
      });

    doc.end();
  });
}
