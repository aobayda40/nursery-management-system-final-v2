import { Router, type IRouter } from "express";
import { Prisma } from "@prisma/client";
import {
  REPORT_DEFINITIONS,
  findReportDefinition,
} from "../lib/reports/registry";
import { toCsv, toExcelBuffer, toPdfBuffer } from "../lib/reports/export";
import type { ExportTable } from "../lib/reports/export";
import { requireRole } from "../middlewares/auth";
import { createAuditLog } from "../lib/audit";
import { prisma } from "../lib/prisma";

const router: IRouter = Router();

/** Convert Prisma Decimal / BigInt / Date values to plain JS types for export. */
function toNum(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  return Number(String(v));
}

function toDateStr(v: Date | null | undefined): string {
  if (!v) return "";
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
}

// ── Parse common query filters ───────────────────────────────────────────────

function parseFilters(query: Record<string, unknown>) {
  const format = (query["format"] as string | undefined) ?? "csv";
  if (!["csv", "xlsx", "pdf"].includes(format)) {
    throw new Error("format must be one of: csv, xlsx, pdf");
  }

  const dateFrom = query["dateFrom"]
    ? new Date(query["dateFrom"] as string)
    : undefined;
  const dateTo = query["dateTo"]
    ? new Date(query["dateTo"] as string)
    : undefined;

  if (dateFrom && isNaN(dateFrom.getTime()))
    throw new Error("dateFrom is not a valid date");
  if (dateTo && isNaN(dateTo.getTime()))
    throw new Error("dateTo is not a valid date");

  const location = (query["location"] as string | undefined) || undefined;

  return { format, dateFrom, dateTo, location };
}

// ── Send the export in the requested format ──────────────────────────────────

async function sendExport(
  res: import("express").Response,
  table: ExportTable,
  format: string,
  filename: string,
  title: string,
): Promise<void> {
  if (format === "xlsx") {
    const buf = await toExcelBuffer(table, title);
    res.setHeader("Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition",
      `attachment; filename="${filename}.xlsx"`);
    res.send(buf);
    return;
  }

  if (format === "pdf") {
    const buf = await toPdfBuffer(table, title);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition",
      `attachment; filename="${filename}.pdf"`);
    res.send(buf);
    return;
  }

  // Default: CSV
  const csv = toCsv(table);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition",
    `attachment; filename="${filename}.csv"`);
  res.send(csv);
}

// ── Report data builders ─────────────────────────────────────────────────────

async function buildInventoryTable(
  location?: string,
): Promise<ExportTable> {
  const items = await prisma.inventoryItem.findMany({
    where: location ? { nurseryLocation: location } : undefined,
    include: { plant: true },
    orderBy: [
      { plant: { category: "asc" } },
      { plant: { commonName: "asc" } },
    ],
  });

  return {
    headers: [
      "Plant Code",
      "Common Name",
      "Botanical Name",
      "Category",
      "Pot Size",
      "Location",
      "Current Stock",
    ],
    rows: items.map((i) => [
      i.plant.plantCode,
      i.plant.commonName,
      i.plant.botanicalName,
      i.plant.category,
      i.potSize,
      i.nurseryLocation,
      i.currentStock,
    ]),
  };
}

async function buildStockMovementTable(
  dateFrom?: Date,
  dateTo?: Date,
  location?: string,
): Promise<ExportTable> {
  const where: Prisma.InventoryMovementWhereInput = {};
  if (dateFrom || dateTo) {
    where.movementDate = {};
    if (dateFrom) where.movementDate.gte = dateFrom;
    if (dateTo) where.movementDate.lte = dateTo;
  }
  if (location) where.nurseryLocation = location;

  const movements = await prisma.inventoryMovement.findMany({
    where,
    include: { plant: true, plantIssue: { include: { project: true } } },
    orderBy: { movementDate: "desc" },
  });

  return {
    headers: [
      "Date",
      "Movement Type",
      "Plant Code",
      "Common Name",
      "Pot Size",
      "Location",
      "Batch Number",
      "Batch Source",
      "Quantity",
      "Cost/Plant",
      "Total Cost",
      "Issue #",
      "Project",
    ],
    rows: movements.map((m) => [
      toDateStr(m.movementDate),
      m.movementType,
      m.plant.plantCode,
      m.plant.commonName,
      m.potSize,
      m.nurseryLocation,
      m.batchNumber,
      m.batchSource,
      m.quantity,
      toNum(m.costPerPlant),
      toNum(m.totalCost),
      m.plantIssue?.issueNumber ?? "",
      m.plantIssue?.project?.projectName ?? "",
    ]),
  };
}

async function buildPurchaseTable(
  dateFrom?: Date,
  dateTo?: Date,
  location?: string,
): Promise<ExportTable> {
  const where: Prisma.PlantBatchWhereInput = {};
  if (dateFrom || dateTo) {
    where.purchaseDate = {};
    if (dateFrom) where.purchaseDate.gte = dateFrom;
    if (dateTo) where.purchaseDate.lte = dateTo;
  }
  if (location) where.nurseryLocation = location;

  const batches = await prisma.plantBatch.findMany({
    where,
    include: { plant: true },
    orderBy: { purchaseDate: "desc" },
  });

  return {
    headers: [
      "Batch Number",
      "Purchase Date",
      "Supplier",
      "Plant Code",
      "Common Name",
      "Category",
      "Pot Size",
      "Location",
      "Qty Purchased",
      "Purchase Price/Plant",
      "Transportation Cost",
      "Other Costs",
      "Total Batch Cost",
      "Cost/Plant",
    ],
    rows: batches.map((b) => [
      b.batchNumber,
      toDateStr(b.purchaseDate),
      b.supplier,
      b.plant.plantCode,
      b.plant.commonName,
      b.plant.category,
      b.potSize,
      b.nurseryLocation,
      b.quantityPurchased,
      toNum(b.purchasePricePerPlant),
      toNum(b.transportationCost),
      toNum(b.otherCosts),
      toNum(b.totalBatchCost),
      toNum(b.costPerPlant),
    ]),
  };
}

async function buildSalesTable(
  dateFrom?: Date,
  dateTo?: Date,
): Promise<ExportTable> {
  const where: Prisma.PlantIssueLineWhereInput = {};
  if (dateFrom || dateTo) {
    where.plantIssue = {
      issueDate: {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      },
    };
  }

  const lines = await prisma.plantIssueLine.findMany({
    where,
    include: {
      plant: true,
      plantIssue: { include: { project: true } },
    },
    orderBy: { plantIssue: { issueDate: "desc" } },
  });

  return {
    headers: [
      "Issue Number",
      "Issue Date",
      "Project Code",
      "Project Name",
      "Plant Code",
      "Common Name",
      "Pot Size",
      "Batch Number",
      "Batch Source",
      "Qty Issued",
      "Cost/Plant",
      "Total Cost",
    ],
    rows: lines.map((l) => [
      l.plantIssue.issueNumber,
      toDateStr(l.plantIssue.issueDate),
      l.plantIssue.project.projectCode,
      l.plantIssue.project.projectName,
      l.plant.plantCode,
      l.plant.commonName,
      l.potSize,
      l.batchNumber,
      l.batchSource,
      l.issueQuantity,
      toNum(l.costPerPlant),
      toNum(l.totalCost),
    ]),
  };
}

async function buildSupplierTable(
  dateFrom?: Date,
  dateTo?: Date,
): Promise<ExportTable> {
  const batchWhere: Prisma.PlantBatchWhereInput = {};
  if (dateFrom || dateTo) {
    batchWhere.purchaseDate = {};
    if (dateFrom) batchWhere.purchaseDate.gte = dateFrom;
    if (dateTo) batchWhere.purchaseDate.lte = dateTo;
  }

  const matWhere: Prisma.MaterialPurchaseWhereInput = {};
  if (dateFrom || dateTo) {
    matWhere.purchaseDate = {};
    if (dateFrom) matWhere.purchaseDate.gte = dateFrom;
    if (dateTo) matWhere.purchaseDate.lte = dateTo;
  }

  const [batches, matPurchases] = await Promise.all([
    prisma.plantBatch.findMany({ where: batchWhere }),
    prisma.materialPurchase.findMany({ where: matWhere }),
  ]);

  type SupplierRow = {
    plantBatches: number;
    plantQty: number;
    plantSpend: number;
    matPurchases: number;
    matSpend: number;
  };

  const map = new Map<string, SupplierRow>();

  for (const b of batches) {
    const existing = map.get(b.supplier) ?? {
      plantBatches: 0,
      plantQty: 0,
      plantSpend: 0,
      matPurchases: 0,
      matSpend: 0,
    };
    existing.plantBatches += 1;
    existing.plantQty += b.quantityPurchased;
    existing.plantSpend += toNum(b.totalBatchCost);
    map.set(b.supplier, existing);
  }

  for (const m of matPurchases) {
    const existing = map.get(m.supplier) ?? {
      plantBatches: 0,
      plantQty: 0,
      plantSpend: 0,
      matPurchases: 0,
      matSpend: 0,
    };
    existing.matPurchases += 1;
    existing.matSpend += toNum(m.totalCost);
    map.set(m.supplier, existing);
  }

  const rows = Array.from(map.entries())
    .sort((a, b) => b[1].plantSpend + b[1].matSpend - (a[1].plantSpend + a[1].matSpend))
    .map(([supplier, data]) => [
      supplier,
      data.plantBatches,
      data.plantQty,
      data.plantSpend.toFixed(2),
      data.matPurchases,
      data.matSpend.toFixed(2),
      (data.plantSpend + data.matSpend).toFixed(2),
    ] as (string | number | null)[]);

  return {
    headers: [
      "Supplier",
      "Plant Batches",
      "Total Plants",
      "Plant Spend",
      "Material Purchases",
      "Material Spend",
      "Total Spend",
    ],
    rows,
  };
}

async function buildLowStockTable(location?: string): Promise<ExportTable> {
  const LOW_STOCK_THRESHOLD = 10;

  const items = await prisma.inventoryItem.findMany({
    where: {
      currentStock: { lte: LOW_STOCK_THRESHOLD },
      ...(location ? { nurseryLocation: location } : {}),
    },
    include: { plant: true },
    orderBy: { currentStock: "asc" },
  });

  return {
    headers: [
      "Plant Code",
      "Common Name",
      "Botanical Name",
      "Category",
      "Pot Size",
      "Location",
      "Current Stock",
    ],
    rows: items.map((i) => [
      i.plant.plantCode,
      i.plant.commonName,
      i.plant.botanicalName,
      i.plant.category,
      i.potSize,
      i.nurseryLocation,
      i.currentStock,
    ]),
  };
}

async function buildPlantCategoryTable(
  location?: string,
): Promise<ExportTable> {
  const items = await prisma.inventoryItem.findMany({
    where: location ? { nurseryLocation: location } : undefined,
    include: { plant: true },
    orderBy: [
      { plant: { category: "asc" } },
      { plant: { commonName: "asc" } },
    ],
  });

  // Group totals
  type CatRow = { totalStock: number; varieties: number };
  const catMap = new Map<string, CatRow>();
  for (const i of items) {
    const existing = catMap.get(i.plant.category) ?? { totalStock: 0, varieties: 0 };
    existing.totalStock += i.currentStock;
    existing.varieties += 1;
    catMap.set(i.plant.category, existing);
  }

  const rows: (string | number | null)[][] = [];

  for (const [category, totals] of Array.from(catMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    // Category summary row
    rows.push([
      `[${category}]`,
      `${totals.varieties} varieties`,
      totals.totalStock,
      "",
      "",
      "",
    ]);

    // Individual items
    for (const i of items.filter((x) => x.plant.category === category)) {
      rows.push([
        "",
        i.plant.commonName,
        i.currentStock,
        i.potSize,
        i.nurseryLocation,
        i.plant.botanicalName,
      ]);
    }
  }

  return {
    headers: [
      "Category",
      "Plant Name",
      "Current Stock",
      "Pot Size",
      "Location",
      "Botanical Name",
    ],
    rows,
  };
}

async function buildMaterialUsageTable(
  dateFrom?: Date,
  dateTo?: Date,
  location?: string,
): Promise<ExportTable> {
  const where: Prisma.MaterialMovementWhereInput = {};
  if (dateFrom || dateTo) {
    where.movementDate = {};
    if (dateFrom) where.movementDate.gte = dateFrom;
    if (dateTo) where.movementDate.lte = dateTo;
  }
  if (location) where.stockLocation = location;

  const movements = await prisma.materialMovement.findMany({
    where,
    include: {
      material: true,
      plantIssue: { include: { project: true } },
    },
    orderBy: { movementDate: "desc" },
  });

  return {
    headers: [
      "Date",
      "Movement Type",
      "Material Code",
      "Material Name",
      "Category",
      "Purchase Number",
      "Location",
      "Quantity",
      "Unit",
      "Unit Cost",
      "Total Cost",
      "Issue #",
      "Project",
    ],
    rows: movements.map((m) => [
      toDateStr(m.movementDate),
      m.movementType,
      m.material.materialCode,
      m.material.name,
      m.material.category,
      m.purchaseNumber,
      m.stockLocation,
      toNum(m.quantity),
      m.material.unit,
      toNum(m.unitCost),
      toNum(m.totalCost),
      m.plantIssue?.issueNumber ?? "",
      m.plantIssue?.project?.projectName ?? "",
    ]),
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────

// GET /reports/categories — open to any authenticated user
router.get("/reports/categories", (_req, res): void => {
  res.json(REPORT_DEFINITIONS);
});

// GET /reports/:reportId/generate — Administrator, Manager, Accountant
router.get(
  "/reports/:reportId/generate",
  requireRole("Administrator", "Manager", "Accountant"),
  async (req, res): Promise<void> => {
    const reportId = req.params["reportId"] as string;
    const report = findReportDefinition(reportId);

    if (!report) {
      res.status(404).json({ error: `Unknown report id: ${reportId}` });
      return;
    }

    let filters: ReturnType<typeof parseFilters>;
    try {
      filters = parseFilters(req.query as Record<string, unknown>);
    } catch (err) {
      res
        .status(400)
        .json({ error: err instanceof Error ? err.message : "Invalid query parameters" });
      return;
    }

    const { format, dateFrom, dateTo, location } = filters;
    const dateTag = dateFrom
      ? `_${dateFrom.toISOString().slice(0, 10)}`
      : "";
    const filename = `${reportId}-report${dateTag}`;

    try {
      let table: ExportTable;

      switch (reportId) {
        case "inventory":
          table = await buildInventoryTable(location);
          break;
        case "stock-movement":
          table = await buildStockMovementTable(dateFrom, dateTo, location);
          break;
        case "purchase":
          table = await buildPurchaseTable(dateFrom, dateTo, location);
          break;
        case "sales":
          table = await buildSalesTable(dateFrom, dateTo);
          break;
        case "supplier":
          table = await buildSupplierTable(dateFrom, dateTo);
          break;
        case "low-stock":
          table = await buildLowStockTable(location);
          break;
        case "plant-category":
          table = await buildPlantCategoryTable(location);
          break;
        case "material-usage":
          table = await buildMaterialUsageTable(dateFrom, dateTo, location);
          break;
        default:
          res.status(400).json({ error: `No data builder for report: ${reportId}` });
          return;
      }

      await sendExport(res, table, format, filename, report.name);

      // Audit logging (non-blocking)
      void createAuditLog({
        req,
        userId: req.user!.sub,
        action: "EXPORT",
        entity: "Report",
        entityId: reportId,
        details: `Generated "${report.name}" in ${format.toUpperCase()} format. Rows: ${table.rows.length}. Date range: ${dateFrom?.toISOString().slice(0, 10) ?? "all"} — ${dateTo?.toISOString().slice(0, 10) ?? "all"}`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Report generation failed";
      res.status(500).json({ error: message });
    }
  },
);

export default router;
