import { useMemo, useRef, useState, useEffect } from "react";
import { type WorkItem } from "@shared/schema";
import { format, differenceInCalendarDays, parseISO, startOfDay, startOfWeek, addDays, subDays } from "date-fns";
import { toPng } from "html-to-image";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { Download, BarChart3 } from "lucide-react";

interface GanttChartProps {
    workItems: WorkItem[];
    projectStartDate?: string;
    projectEndDate?: string;
}

function getProgressColor(progress: number): string {
    if (progress >= 80) return "bg-emerald-600";
    if (progress >= 40) return "bg-amber-500";
    return "bg-red-500";
}

function getProgressColorBase(progress: number): string {
    if (progress >= 80) return "bg-emerald-400";
    if (progress >= 40) return "bg-amber-300";
    return "bg-red-300";
}

export default function GanttChart({ workItems, projectStartDate, projectEndDate }: GanttChartProps) {
    const ganttRef = useRef<HTMLDivElement>(null);
    const [scrollMode, setScrollMode] = useState(false);

    const { ganttStart, ganttEnd, totalDays, todayPosition, months, weeks, sortedItems } = useMemo(() => {
        // Determine time range from all work items + project dates
        // Auto-sort work items to ensure chronological order regardless of DB state
        const sortedItems = [...workItems].sort((a, b) => {
            const dateA = new Date(a.startDate || "").getTime() || 0;
            const dateB = new Date(b.startDate || "").getTime() || 0;
            if (dateA !== dateB) return dateA - dateB;
            return a.id - b.id;
        });

        let earliest = projectStartDate ? startOfDay(new Date(projectStartDate)) : startOfDay(new Date());
        let latest = projectEndDate ? startOfDay(new Date(projectEndDate)) : startOfDay(new Date());

        for (const item of sortedItems) {
            if (item.startDate) {
                const d = startOfDay(new Date(item.startDate));
                if (d < earliest) earliest = d;
            }
            if (item.endDate) {
                const d = startOfDay(new Date(item.endDate));
                if (d > latest) latest = d;
            }
        }

        // Add a 4 day margin/padding on start and end so bars don't clip text against the label boundary
        const ganttStart = subDays(startOfDay(earliest), 4);
        const ganttEnd = addDays(startOfDay(latest), 4);
        const totalDays = Math.max(1, differenceInCalendarDays(ganttEnd, ganttStart) + 1);
        const today = startOfDay(new Date());

        const todayOffsetMs = today.getTime() - ganttStart.getTime();
        const totalMs = totalDays * 24 * 60 * 60 * 1000;

        const todayPosition = todayOffsetMs >= 0 && todayOffsetMs <= totalMs
            ? (todayOffsetMs / totalMs) * 100
            : null;

        // Generate month labels
        const months: { label: string; position: number; width: number }[] = [];
        let current = new Date(ganttStart);
        while (current <= ganttEnd) {
            const monthStart = startOfDay(new Date(current.getFullYear(), current.getMonth(), 1));
            const nextMonthStart = startOfDay(new Date(current.getFullYear(), current.getMonth() + 1, 1));

            const effectiveStart = monthStart < ganttStart ? ganttStart : monthStart;
            const effectiveEnd = nextMonthStart > ganttEnd ? ganttEnd : nextMonthStart;

            // No +1 day needed, we use absolute boundaries up to next month
            const pos = ((effectiveStart.getTime() - ganttStart.getTime()) / totalMs) * 100;
            const width = ((effectiveEnd.getTime() - effectiveStart.getTime()) / totalMs) * 100;

            months.push({
                label: format(effectiveStart, "MMM yyyy"),
                position: pos,
                width,
            });
            current = startOfDay(new Date(current.getFullYear(), current.getMonth() + 1, 1));
        }

        // Generate week separators (every Monday)
        const weeks: { position: number }[] = [];
        let currentWeek = startOfWeek(ganttStart, { weekStartsOn: 1 });
        if (currentWeek < ganttStart) {
            currentWeek = addDays(currentWeek, 7);
        }
        while (currentWeek <= ganttEnd) {
            const totalMs = totalDays * 24 * 60 * 60 * 1000;
            const pos = ((currentWeek.getTime() - ganttStart.getTime()) / totalMs) * 100;
            if (pos >= 0 && pos <= 100) {
                weeks.push({ position: pos });
            }
            currentWeek = addDays(currentWeek, 7);
        }

        return { ganttStart, ganttEnd, totalDays, todayPosition, months, weeks, sortedItems };
    }, [workItems, projectStartDate, projectEndDate]);

    const validItems = sortedItems.filter((item) => item.startDate && item.endDate);

    const handleExportPng = async () => {
        if (!ganttRef.current || validItems.length === 0) return;
        
        const node = ganttRef.current;
        const originalScrollLeft = node.scrollLeft;
        
        try {
            // Force capture full width by removing constraints
            const originalOverflow = node.style.overflow;
            node.style.overflow = 'visible';
            node.style.width = 'max-content';
            
            const dataUrl = await toPng(node, {
                pixelRatio: 3,
                backgroundColor: '#ffffff',
                width: node.scrollWidth + 48,
                height: node.scrollHeight + 48,
                style: {
                    margin: '0',
                    padding: '24px',
                }
            });
            
            // Restore immediately
            node.style.overflow = originalOverflow;
            node.style.width = '';
            node.scrollLeft = originalScrollLeft;
            
            const link = document.createElement('a');
            link.download = `gantt-chart-${format(new Date(), 'yyyyMMdd')}.png`;
            link.href = dataUrl;
            link.click();
        } catch (err) {
            console.error('Export failed:', err);
        }
    };

    useEffect(() => {
        const handleVoiceAction = (e: any) => {
            if (e.detail === "EXPORT_TIMELINE" && validItems.length > 0) {
                handleExportPng();
            }
        };

        window.addEventListener("voice-action", handleVoiceAction);
        return () => window.removeEventListener("voice-action", handleVoiceAction);
    }, [validItems.length]);

    if (validItems.length === 0) {
        return (
            <Card className="border-border/50 shadow-md">
                <CardHeader className="pb-3 bg-muted/10 border-b border-border/10">
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-primary" />
                        Progress Timeline
                    </CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                    <div className="text-center py-12 text-muted-foreground">
                        <BarChart3 className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        <p className="text-sm">Data jadwal belum tersedia.</p>
                        <p className="text-xs mt-1">Tambahkan tanggal mulai dan selesai pada sub-pekerjaan untuk menampilkan Gantt chart.</p>
                    </div>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="border-border/50 shadow-md">
            <CardHeader className="pb-3 bg-muted/10 border-b border-border/10">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <CardTitle className="text-base font-bold flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-primary" />
                            Progress Timeline
                        </CardTitle>
                        <div className="flex bg-muted/50 p-0.5 rounded-lg ml-2">
                            <button
                                onClick={() => setScrollMode(false)}
                                className={`text-[11px] px-2.5 py-1 rounded-md transition-all ${!scrollMode ? "bg-white shadow-sm font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                Overview
                            </button>
                            <button
                                onClick={() => setScrollMode(true)}
                                className={`text-[11px] px-2.5 py-1 rounded-md transition-all ${scrollMode ? "bg-white shadow-sm font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                Scroll Detail
                            </button>
                        </div>
                    </div>
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={handleExportPng}
                        className="gap-1 text-xs text-muted-foreground hover:text-primary"
                    >
                        <Download className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Export</span>
                    </Button>
                </div>
            </CardHeader>
            <CardContent className="pt-4 px-2 sm:px-6">
                <div ref={ganttRef} className={scrollMode ? "overflow-x-auto" : ""}>
                    {/* Month labels - same flex structure as Gantt rows */}
                    <div className="flex items-center gap-0" style={{ minWidth: scrollMode ? `${Math.max(600, months.length * 120)}px` : undefined }}>
                        <div className="w-[300px] flex-shrink-0 sticky left-0 z-30 bg-white" />
                        <div className="flex-1 relative h-6 mb-1">
                            {months.map((m, i) => (
                                <div
                                    key={i}
                                    className="absolute text-[10px] font-semibold text-muted-foreground truncate border-l border-border/80 pl-1"
                                    style={{ left: `${m.position}%`, width: `${m.width}%` }}
                                >
                                    {m.label}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Gantt rows */}
                    <div className="space-y-1" style={{ minWidth: scrollMode ? `${Math.max(600, months.length * 120)}px` : undefined }}>
                        {validItems.map((item) => {
                            const itemStart = startOfDay(new Date(item.startDate!));
                            const itemEnd = startOfDay(new Date(item.endDate!));

                            const startOffsetMs = itemStart.getTime() - ganttStart.getTime();
                            const durationMs = (itemEnd.getTime() - itemStart.getTime()) + (24 * 60 * 60 * 1000);
                            const left = (startOffsetMs / (totalDays * 24 * 60 * 60 * 1000)) * 100;
                            const width = (durationMs / (totalDays * 24 * 60 * 60 * 1000)) * 100;

                            return (
                                <div key={item.id} className="flex items-center gap-0 group">
                                    {/* Label */}
                                    <div className="w-[300px] flex-shrink-0 pl-4 pr-3 text-right sticky left-0 z-20 bg-white group-hover:bg-gray-50/80 transition-colors py-1 border-r border-border/40">
                                        <span className="text-xs font-medium text-gray-700 truncate block" title={item.name}>
                                            {item.name}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground">
                                            {item.weight}% bobot
                                        </span>
                                    </div>

                                    {/* Bar track */}
                                    <div className="flex-1 relative h-8 bg-muted/20 rounded border border-border/20">
                                        {/* Month separator lines */}
                                        {months.map((m, mi) => mi > 0 && (
                                            <div
                                                key={`sep-${mi}`}
                                                className="absolute top-0 bottom-0 border-l border-gray-400/80 z-0"
                                                style={{ left: `${m.position}%` }}
                                            />
                                        ))}
                                        {/* Week separator lines */}
                                        {scrollMode && weeks.map((w, wi) => w.position > 0 && w.position < 100 && (
                                            <div
                                                key={`week-${wi}`}
                                                className="absolute top-0 bottom-0 border-l border-gray-300 border-dashed z-0"
                                                style={{ left: `${w.position}%` }}
                                            />
                                        ))}
                                        {/* Today line */}
                                        {todayPosition !== null && (
                                            <div
                                                className="absolute top-0 bottom-0 w-px bg-red-400 z-20"
                                                style={{ left: `${todayPosition}%` }}
                                            >
                                                {item.id === validItems[0].id && (
                                                    <span className="absolute -top-5 -translate-x-1/2 text-[9px] font-bold text-red-500 whitespace-nowrap">
                                                        Hari ini
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        {/* Background bar (full duration) */}
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <div
                                                    className={`absolute top-1 bottom-1 rounded-sm ${getProgressColorBase(item.currentProgress)} border ${item.currentProgress >= 80 ? 'border-emerald-500' : item.currentProgress >= 40 ? 'border-amber-400' : 'border-red-400'} transition-all duration-300 cursor-pointer shadow-sm`}
                                                    style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%` }}
                                                >
                                                    {/* Progress fill */}
                                                    <div
                                                        className={`h-full rounded-sm ${getProgressColor(item.currentProgress)} transition-all duration-500`}
                                                        style={{ width: `${item.currentProgress}%` }}
                                                    />
                                                    {/* Start Date (Left) */}
                                                    <span className="absolute right-full mr-1.5 top-1/2 -translate-y-1/2 text-[9px] font-bold text-gray-600 whitespace-nowrap z-10 drop-shadow-sm">
                                                        {format(itemStart, "dd MMM")}
                                                    </span>
                                                    {/* End Date (Right) */}
                                                    <span className="absolute left-full ml-1.5 top-1/2 -translate-y-1/2 text-[9px] font-bold text-gray-600 whitespace-nowrap z-10 drop-shadow-sm">
                                                        {format(itemEnd, "dd MMM")}
                                                    </span>
                                                    {/* Progress label */}
                                                    {width > 3 && (
                                                        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white drop-shadow-sm">
                                                            {item.currentProgress}%
                                                        </span>
                                                    )}
                                                </div>
                                            </TooltipTrigger>
                                            <TooltipContent side="top" className="text-xs bg-white text-gray-800 border border-gray-200 shadow-lg">
                                                <div className="space-y-1">
                                                    <div className="font-bold">{item.name}</div>
                                                    <div>Progress: {item.currentProgress}%</div>
                                                    <div>Mulai: {format(itemStart, "dd MMM yyyy")}</div>
                                                    <div>Selesai: {format(itemEnd, "dd MMM yyyy")}</div>
                                                    <div>Durasi: {durationMs / (24 * 60 * 60 * 1000)} hari</div>
                                                </div>
                                            </TooltipContent>
                                        </Tooltip>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Legend - same flex structure as Gantt rows */}
                    <div className="flex items-center gap-0 mt-4 pt-3 border-t border-border/30" style={{ minWidth: scrollMode ? `${Math.max(600, months.length * 120)}px` : undefined }}>
                        <div className="w-[300px] flex-shrink-0 sticky left-0 z-30 bg-white" />
                        <div className="flex-1 flex items-center gap-4">
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-emerald-400 border border-emerald-500" />
                                <span className="text-[10px] text-muted-foreground">≥80%</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-amber-300 border border-amber-400" />
                                <span className="text-[10px] text-muted-foreground">40-79%</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-red-300 border border-red-400" />
                                <span className="text-[10px] text-muted-foreground">&lt;40%</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-px h-3 bg-red-400" />
                                <span className="text-[10px] text-muted-foreground">Hari ini</span>
                            </div>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
