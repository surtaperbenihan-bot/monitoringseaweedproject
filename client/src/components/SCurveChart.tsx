import { useState, useMemo, useRef, useEffect } from "react";
import {
  LineChart,
  Line,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";
import { type ProgressLog } from "@shared/schema";
import {
  format,
  parseISO,
  isSameWeek,
  eachDayOfInterval,
  startOfDay,
} from "date-fns";
import { Button } from "@/components/ui/button";
import { calculatePlannedSCurveProgress } from "@/lib/scurve";

interface SCurveChartProps {
  data: ProgressLog[];
  height?: number;
  startDate?: string;
  endDate?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatActualNodeLabel(value: unknown): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "";
  return `${value.toFixed(1)}%`;
}

export default function SCurveChart({ data, height = 300, startDate, endDate }: SCurveChartProps) {
  const [viewMode, setViewMode] = useState<"daily" | "weekly">("weekly"); // Default to weekly
  const [scrollMode, setScrollMode] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const exportChartRef = useRef<HTMLDivElement | null>(null);

  const chartData = useMemo(() => {
    if (!startDate || !endDate) return [];

    const scheduleStart = startOfDay(parseISO(startDate));
    const scheduleEnd = startOfDay(parseISO(endDate));
    const today = startOfDay(new Date());

    // Safety check
    if (scheduleStart > scheduleEnd) return [];

    // Sort actual logs ascending by date, then id.
    const sortedLogs = [...data]
      .map((log) => ({ ...log, parsedDate: parseISO(log.date) }))
      .filter((log) => !Number.isNaN(log.parsedDate.getTime()))
      .sort((a, b) => {
        const dateDelta = a.parsedDate.getTime() - b.parsedDate.getTime();
        if (dateDelta !== 0) return dateDelta;
        return a.id - b.id;
      });

    // Build map: one actual log value per day (canonical = earliest row per day).
    // This aligns with backend upsert behavior that updates the first row on that date.
    const logsByDay = new Map<string, number>();
    for (const log of sortedLogs) {
      const dayKey = format(startOfDay(log.parsedDate), "yyyy-MM-dd");
      if (!logsByDay.has(dayKey)) {
        logsByDay.set(dayKey, log.actualProgress);
      }
    }

    // Include context before schedule when updates were logged earlier.
    const firstLogDay = sortedLogs.length > 0 ? startOfDay(sortedLogs[0].parsedDate) : null;
    let timelineStart = scheduleStart;
    if (firstLogDay && firstLogDay < timelineStart) timelineStart = firstLogDay;
    if (today < timelineStart) timelineStart = today;

    const days = eachDayOfInterval({ start: timelineStart, end: scheduleEnd });
    const lastLogDay = sortedLogs.length > 0 ? startOfDay(sortedLogs[sortedLogs.length - 1].parsedDate) : null;
    const actualCutoffDay = lastLogDay
      ? (lastLogDay < today ? lastLogDay : today)
      : today;

    let runningActual = 0;

    // Generate full timeline.
    return days.map((day) => {
      const planned = calculatePlannedSCurveProgress(day, scheduleStart, scheduleEnd);
      const dayKey = format(day, "yyyy-MM-dd");
      const dayLogActual = logsByDay.get(dayKey);
      const hasActualLog = dayLogActual !== undefined;

      let actual = undefined;

      // Actual is cumulative, monotonic, and hard-stops at today or last log day.
      if (day <= actualCutoffDay) {
        if (hasActualLog) {
          // Treat explicit log as source of truth (supports correction/backfill edits).
          runningActual = clamp(dayLogActual!, 0, 100);
        }
        actual = runningActual;
      }

      return {
        date: day,
        formattedDate: format(day, 'MMM d'),
        plannedProgress: parseFloat(planned.toFixed(1)),
        actualProgress: actual !== undefined ? parseFloat(actual.toFixed(1)) : null,
        hasActualLog,
      };
    });
  }, [startDate, endDate, data]);

  // Filter data based on view mode.
  // Weekly uses end-of-week anchors + actual log days so S-shape stays readable.
  const filteredData = chartData.filter((item, index, array) => {
    if (viewMode === "daily") return true;

    const isFirst = index === 0;
    const isLast = index === array.length - 1;
    if (isFirst || isLast || item.hasActualLog) return true;

    const next = array[index + 1];
    if (!next) return true;

    const isEndOfWeek = !isSameWeek(item.date, next.date);
    return isEndOfWeek;
  });
  const exportWidth = Math.max(2200, chartData.length * 55);
  const exportHeight = Math.max(560, height * 1.8);
  const plannedDot = {
    r: viewMode === "daily" ? 2 : 3,
    strokeWidth: 0,
    fill: "hsl(var(--primary))",
  };
  const actualDot = {
    r: viewMode === "daily" ? 2.4 : 3.2,
    strokeWidth: 0,
    fill: "#10b981",
  };

  const handleExportHighResPng = async () => {
    if (!exportChartRef.current) return;
    let url: string | null = null;

    try {
      setIsExporting(true);

      // Let browser finish render of off-screen export chart
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

      const svgElement = exportChartRef.current.querySelector("svg") as SVGSVGElement | null;
      if (!svgElement) {
        throw new Error("Export chart SVG not found");
      }

      const rect = svgElement.getBoundingClientRect();
      const baseWidth = Math.max(1, Math.round(rect.width));
      const baseHeight = Math.max(1, Math.round(rect.height));

      const clonedSvg = svgElement.cloneNode(true) as SVGSVGElement;
      clonedSvg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clonedSvg.setAttribute("width", String(baseWidth));
      clonedSvg.setAttribute("height", String(baseHeight));

      const serializedSvg = new XMLSerializer().serializeToString(clonedSvg);
      const blob = new Blob([serializedSvg], { type: "image/svg+xml;charset=utf-8" });
      url = URL.createObjectURL(blob);

      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = () => resolve(null);
        image.onerror = reject;
        image.src = url!;
      });

      const targetScale = 3;
      const maxCanvasSide = 16384;
      const scale = Math.max(
        1,
        Math.min(targetScale, maxCanvasSide / baseWidth, maxCanvasSide / baseHeight)
      );

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(baseWidth * scale));
      canvas.height = Math.max(1, Math.floor(baseHeight * scale));

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");

      ctx.scale(scale, scale);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, baseWidth, baseHeight);
      ctx.drawImage(image, 0, 0, baseWidth, baseHeight);

      const fileTimestamp = format(new Date(), "yyyyMMdd-HHmmss");
      const downloadLink = document.createElement("a");
      downloadLink.download = `s-curve-daily-detail-${fileTimestamp}.png`;
      downloadLink.href = canvas.toDataURL("image/png");
      downloadLink.click();
    } catch (error) {
      console.error("Export PNG failed:", error);
      window.alert("Gagal export PNG. Silakan coba lagi.");
    } finally {
      if (url) {
        URL.revokeObjectURL(url);
      }
      setIsExporting(false);
    }
  };

  useEffect(() => {
    const handleVoiceAction = (e: any) => {
      if (e.detail === "EXPORT_SCURVE" && !isExporting && chartData.length > 0) {
        handleExportHighResPng();
      }
    };
    
    window.addEventListener("voice-action", handleVoiceAction);
    return () => window.removeEventListener("voice-action", handleVoiceAction);
  }, [isExporting, chartData.length]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white/95 backdrop-blur border border-border p-4 rounded-xl shadow-xl z-50">
          <p className="font-display font-bold text-gray-900 mb-2">{label || 'Unknown Date'}</p>
          {payload.map((entry: any, index: number) => {
            // Only render valid entries
            if (!entry || typeof entry.value === 'undefined') return null;
            return (
              <div key={`tooltip-${index}`} className="flex items-center gap-2 mb-1 last:mb-0">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: entry.color || '#ccc' }}
                />
                <span className="text-sm text-gray-600 font-medium">
                  {entry.name || 'Progress'}:
                </span>
                <span className="text-sm font-bold text-gray-900">
                  {entry.value !== null ? `${entry.value}%` : '-'}
                </span>
              </div>
            );
          })}
        </div>
      );
    }
    return null;
  };

  if (!startDate || !endDate) {
    return (
      <div style={{ width: '100%', height }} className="bg-white rounded-2xl border border-border/50 p-4 shadow-sm flex items-center justify-center text-muted-foreground">
        No schedule dates defined.
      </div>
    );
  }

  // Calculate dynamic width for scroll mode
  const itemWidth = viewMode === "daily" ? 40 : 100;
  const dynamicWidth = Math.max(1000, filteredData.length * itemWidth);

  return (
    <div style={{ height }} className="bg-white rounded-2xl border border-border/50 p-4 shadow-sm flex flex-col w-full">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 px-2 gap-4">
        <div className="flex items-center gap-4">
          <h3 className="font-display font-semibold text-lg">Progress S-Curve</h3>
          <div className="flex bg-muted/50 p-1 rounded-lg">
            <button
              onClick={() => setViewMode("daily")}
              className={`text-xs px-3 py-1 rounded-md transition-all ${viewMode === "daily" ? "bg-white shadow-sm font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              Daily
            </button>
            <button
              onClick={() => setViewMode("weekly")}
              className={`text-xs px-3 py-1 rounded-md transition-all ${viewMode === "weekly" ? "bg-white shadow-sm font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              Weekly
            </button>
          </div>
          <div className="flex bg-muted/50 p-1 rounded-lg ml-2">
            <button
              onClick={() => setScrollMode(false)}
              className={`text-xs px-3 py-1 rounded-md transition-all ${!scrollMode ? "bg-white shadow-sm font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              Overview
            </button>
            <button
              onClick={() => setScrollMode(true)}
              className={`text-xs px-3 py-1 rounded-md transition-all ${scrollMode ? "bg-white shadow-sm font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              Scroll Detail
            </button>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportHighResPng}
            disabled={isExporting || chartData.length === 0}
            className="h-8"
          >
            {isExporting ? "Exporting..." : "Export PNG (Hi-Res Daily)"}
          </Button>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-primary" />
            <span className="text-xs text-muted-foreground font-medium">Planned</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500" />
            <span className="text-xs text-muted-foreground font-medium">Actual</span>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative">
        <div className={`absolute inset-0 ${scrollMode ? 'overflow-x-auto pb-2' : ''}`}>
          <div style={{ width: scrollMode ? dynamicWidth : '100%', height: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={filteredData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis
                  dataKey="formattedDate"
                  tick={{ fill: '#6b7280', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  dy={10}
                  minTickGap={30}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#6b7280', fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  dx={-10}
                  unit="%"
                />
                <Tooltip content={<CustomTooltip />} isAnimationActive={false} />
                <Line
                  type="monotone"
                  dataKey="plannedProgress"
                  name="Planned Progress"
                  stroke="hsl(var(--primary))"
                  strokeWidth={3}
                  dot={plannedDot}
                  activeDot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="actualProgress"
                  name="Actual Progress"
                  stroke="#10b981" // Emerald-500
                  strokeWidth={3}
                  dot={actualDot}
                  activeDot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Off-screen chart for high-resolution export (Daily + Detail) */}
      <div
        ref={exportChartRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          left: "-10000px",
          top: "0",
          width: `${exportWidth}px`,
          height: `${exportHeight}px`,
          background: "#ffffff",
          pointerEvents: "none",
          opacity: 0,
        }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 20, right: 40, bottom: 80, left: 20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
            <XAxis
              dataKey="formattedDate"
              tick={{ fill: "#6b7280", fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              interval={0}
              angle={-35}
              textAnchor="end"
              height={70}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: "#6b7280", fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              unit="%"
            />
            <Line
              type="monotone"
              dataKey="plannedProgress"
              name="Planned Progress"
              stroke="#2563eb"
              strokeWidth={3}
              dot={{ r: 2.2, strokeWidth: 0, fill: "#2563eb" }}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="actualProgress"
              name="Actual Progress"
              stroke="#10b981"
              strokeWidth={3}
              dot={{ r: 2.4, strokeWidth: 0, fill: "#10b981" }}
              activeDot={false}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="actualProgress"
                position="top"
                formatter={formatActualNodeLabel}
                fill="#047857"
                fontSize={11}
                offset={8}
              />
            </Line>
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
