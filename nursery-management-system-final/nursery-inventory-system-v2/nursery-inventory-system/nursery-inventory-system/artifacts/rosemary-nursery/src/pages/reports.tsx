import { useState } from "react";
import { useGetReportCategories } from "@workspace/api-client-react";
import { useHasRole } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  TrendingUp,
  Package,
  ShoppingCart,
  Users,
  AlertTriangle,
  Leaf,
  Boxes,
  RotateCcw,
} from "lucide-react";
import { clsx } from "clsx";

// ── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = "csv" | "xlsx" | "pdf";

interface ReportGroup {
  label: string;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
}

const REPORT_GROUPS: Record<string, ReportGroup> = {
  Inventory: {
    label: "Inventory",
    color: "bg-green-100 text-green-800",
    icon: Package,
  },
  Movements: {
    label: "Movements",
    color: "bg-blue-100 text-blue-800",
    icon: TrendingUp,
  },
  Purchasing: {
    label: "Purchasing",
    color: "bg-orange-100 text-orange-800",
    icon: ShoppingCart,
  },
  Sales: {
    label: "Sales",
    color: "bg-purple-100 text-purple-800",
    icon: Leaf,
  },
  Suppliers: {
    label: "Suppliers",
    color: "bg-yellow-100 text-yellow-800",
    icon: Users,
  },
};

const REPORT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  inventory: Package,
  "stock-movement": TrendingUp,
  purchase: ShoppingCart,
  sales: Leaf,
  supplier: Users,
  "low-stock": AlertTriangle,
  "plant-category": BarChart3,
  "material-usage": Boxes,
};

const FORMAT_OPTIONS: { value: ExportFormat; label: string; icon: React.ComponentType<{ className?: string }>; description: string }[] = [
  {
    value: "csv",
    label: "CSV",
    icon: FileText,
    description: "Comma-separated, opens in Excel",
  },
  {
    value: "xlsx",
    label: "Excel",
    icon: FileSpreadsheet,
    description: "Formatted .xlsx workbook",
  },
  {
    value: "pdf",
    label: "PDF",
    icon: FileText,
    description: "Printable PDF document",
  },
];

// Reports that support date filtering
const DATE_FILTERED_REPORTS = new Set([
  "stock-movement",
  "purchase",
  "sales",
  "supplier",
  "material-usage",
]);

// Reports that support location filtering
const LOCATION_FILTERED_REPORTS = new Set([
  "inventory",
  "stock-movement",
  "purchase",
  "low-stock",
  "plant-category",
  "material-usage",
]);

// ── Download helper ──────────────────────────────────────────────────────────

async function downloadReport(opts: {
  reportId: string;
  format: ExportFormat;
  dateFrom?: string;
  dateTo?: string;
  location?: string;
}): Promise<void> {
  const params = new URLSearchParams({ format: opts.format });
  if (opts.dateFrom) params.set("dateFrom", opts.dateFrom);
  if (opts.dateTo) params.set("dateTo", opts.dateTo);
  if (opts.location) params.set("location", opts.location);

  const url = `/api/reports/${opts.reportId}/generate?${params.toString()}`;

  const res = await fetch(url, { credentials: "include" });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `Server error ${res.status}`);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;

  // Infer filename from Content-Disposition or build one
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const filenameMatch = disposition.match(/filename="([^"]+)"/);
  a.download = filenameMatch?.[1] ?? `${opts.reportId}-report.${opts.format}`;

  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

// ── Main component ───────────────────────────────────────────────────────────

export default function Reports() {
  const { toast } = useToast();
  const canGenerate = useHasRole("Administrator", "Manager", "Accountant");

  const { data: reports, isLoading, isError, refetch } = useGetReportCategories();

  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [location, setLocation] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);

  const activeReport = reports?.find((r) => r.id === selectedReport);

  const showDateFilters =
    selectedReport && DATE_FILTERED_REPORTS.has(selectedReport);
  const showLocationFilter =
    selectedReport && LOCATION_FILTERED_REPORTS.has(selectedReport);

  const handleGenerate = async () => {
    if (!selectedReport) return;
    setIsDownloading(true);
    try {
      await downloadReport({
        reportId: selectedReport,
        format,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        location: location || undefined,
      });
      toast({
        title: "Report downloaded",
        description: `${activeReport?.name ?? selectedReport} exported as ${format.toUpperCase()}.`,
      });
    } catch (err) {
      toast({
        title: "Export failed",
        description:
          err instanceof Error ? err.message : "Could not generate the report.",
        variant: "destructive",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleReset = () => {
    setDateFrom("");
    setDateTo("");
    setLocation("");
    setFormat("csv");
  };

  // ── Group reports by category ────────────────────────────────────────────

  const grouped = (reports ?? []).reduce<Record<string, typeof reports>>((acc, r) => {
    (acc[r.group] ??= []).push(r);
    return acc;
  }, {} as Record<string, typeof reports>);

  // ── Render ───────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4 text-center">
        <BarChart3 className="w-10 h-10 text-muted-foreground/50" />
        <div>
          <p className="font-medium text-foreground">Failed to load reports</p>
          <p className="text-sm text-muted-foreground mt-1">
            Could not fetch the report catalog from the server.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden">
      {/* Page header */}
      <div className="px-6 py-5 border-b bg-card shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-serif text-foreground font-semibold">
              Analytics &amp; Reports
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Generate and export reports for inventory, stock movements, purchasing, and more.
            </p>
          </div>
          {!canGenerate && (
            <Badge variant="outline" className="text-xs">
              View-only — contact an Administrator or Manager to export
            </Badge>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-7xl">
          {/* ── Left: Report selector ──────────────────────────────────── */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
              Available Reports
            </h2>

            {isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-20 rounded-lg bg-muted/50 animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-5">
                {Object.entries(grouped).map(([group, groupReports]) => {
                  const meta = REPORT_GROUPS[group];
                  const GroupIcon = meta?.icon ?? BarChart3;

                  return (
                    <div key={group}>
                      <div className="flex items-center gap-2 mb-2">
                        <GroupIcon className="w-3.5 h-3.5 text-muted-foreground" />
                        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                          {group}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {groupReports?.map((report) => {
                          const isSelected = selectedReport === report.id;
                          const ReportIcon =
                            REPORT_ICONS[report.id] ?? BarChart3;

                          return (
                            <button
                              key={report.id}
                              onClick={() =>
                                setSelectedReport(
                                  isSelected ? null : report.id,
                                )
                              }
                              className={clsx(
                                "w-full flex items-start gap-3 p-3.5 rounded-lg border text-left transition-all cursor-pointer",
                                isSelected
                                  ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30"
                                  : "border-border bg-card hover:border-primary/40 hover:bg-accent/50",
                              )}
                            >
                              <div
                                className={clsx(
                                  "shrink-0 w-8 h-8 rounded-md flex items-center justify-center mt-0.5",
                                  isSelected
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-muted text-muted-foreground",
                                )}
                              >
                                <ReportIcon className="w-4 h-4" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-medium text-foreground">
                                    {report.name}
                                  </p>
                                  <Badge
                                    variant="outline"
                                    className={clsx(
                                      "text-[10px] px-1.5 py-0",
                                      meta?.color,
                                    )}
                                  >
                                    {group}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {report.description}
                                </p>
                              </div>
                              {isSelected && (
                                <div className="shrink-0 w-2 h-2 rounded-full bg-primary mt-3" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Right: Export panel ────────────────────────────────────── */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
              Export Options
            </h2>

            <Card className="sticky top-6">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {activeReport ? activeReport.name : "Select a report"}
                </CardTitle>
                {activeReport && (
                  <CardDescription className="text-xs">
                    {activeReport.description}
                  </CardDescription>
                )}
              </CardHeader>
              <Separator />
              <CardContent className="pt-4 space-y-5">
                {/* Format selector */}
                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Export Format
                  </Label>
                  <div className="grid grid-cols-3 gap-2">
                    {FORMAT_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.value}
                          onClick={() => setFormat(opt.value)}
                          className={clsx(
                            "flex flex-col items-center gap-1 p-2.5 rounded-md border text-center transition-all cursor-pointer",
                            format === opt.value
                              ? "border-primary bg-primary/5 shadow-sm"
                              : "border-border bg-background hover:bg-accent/60",
                          )}
                          title={opt.description}
                        >
                          <Icon
                            className={clsx(
                              "w-4 h-4",
                              format === opt.value
                                ? "text-primary"
                                : "text-muted-foreground",
                            )}
                          />
                          <span
                            className={clsx(
                              "text-xs font-medium",
                              format === opt.value
                                ? "text-primary"
                                : "text-muted-foreground",
                            )}
                          >
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Date range */}
                {showDateFilters && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Date Range
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="dateFrom" className="text-xs text-muted-foreground">
                          From
                        </Label>
                        <Input
                          id="dateFrom"
                          type="date"
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                          className="text-sm h-8"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="dateTo" className="text-xs text-muted-foreground">
                          To
                        </Label>
                        <Input
                          id="dateTo"
                          type="date"
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                          className="text-sm h-8"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Leave blank to include all dates
                    </p>
                  </div>
                )}

                {/* Location filter */}
                {showLocationFilter && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Location Filter
                    </Label>
                    <Input
                      placeholder="e.g. Nursery A (optional)"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="text-sm h-8"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Leave blank to include all locations
                    </p>
                  </div>
                )}

                {/* Empty state when no report selected */}
                {!selectedReport && (
                  <div className="py-6 text-center text-muted-foreground/60">
                    <BarChart3 className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-xs">
                      Select a report from the left to configure and export
                    </p>
                  </div>
                )}

                {/* Actions */}
                {selectedReport && (
                  <div className="space-y-2 pt-1">
                    {canGenerate ? (
                      <Button
                        className="w-full"
                        onClick={handleGenerate}
                        disabled={isDownloading}
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Generating…
                          </>
                        ) : (
                          <>
                            <Download className="mr-2 h-4 w-4" />
                            Export{" "}
                            {format.toUpperCase()}
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button className="w-full" disabled>
                        <Download className="mr-2 h-4 w-4" />
                        Export (no permission)
                      </Button>
                    )}

                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full text-muted-foreground"
                      onClick={handleReset}
                    >
                      <RotateCcw className="mr-2 h-3 w-3" />
                      Reset filters
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Info card */}
            <Card className="bg-muted/30 border-dashed">
              <CardContent className="pt-4 pb-4">
                <p className="text-xs text-muted-foreground">
                  <strong className="text-foreground/70">CSV</strong> — opens in
                  any spreadsheet app.{" "}
                  <strong className="text-foreground/70">Excel</strong> — styled
                  .xlsx with frozen headers.{" "}
                  <strong className="text-foreground/70">PDF</strong> —
                  print-ready report with pagination.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
