import { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { type Project } from "@shared/schema";
import { useProjectProgress } from "@/hooks/use-projects";
import { format, differenceInCalendarDays, parseISO, startOfDay, startOfWeek, addDays } from "date-fns";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BarChart3, Download, ExternalLink, GripVertical, ArrowUpDown } from "lucide-react";
import { Link } from "wouter";
import { toPng } from "html-to-image";
import { computeEWSStatus, getEWSBadgeInfo } from "@/lib/ews";
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
} from "@dnd-kit/core";
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";


interface DashboardGanttProps {
    projects: Project[];
}

function getCategoryColors(isKontraktual: boolean): {
    bg: string;
    fill: string;
    border: string;
    text: string;
    borderStyle: string;
} {
    if (!isKontraktual) return {
        bg: "bg-purple-100",
        fill: "bg-purple-500",
        border: "border-purple-300",
        text: "text-purple-700",
        borderStyle: "border-dashed",
    };
    return { bg: "", fill: "", border: "", text: "", borderStyle: "border-solid" };
}

function getStatusColor(status?: string | null, progress?: number): {
    bg: string;
    fill: string;
    border: string;
    text: string;
} {
    const s = (status || "").trim().toLowerCase();
    if (s === "delayed") return {
        bg: "bg-red-200",
        fill: "bg-red-500",
        border: "border-red-400",
        text: "text-red-700",
    };
    if (s === "done" || s === "completed") return {
        bg: "bg-emerald-200",
        fill: "bg-emerald-500",
        border: "border-emerald-400",
        text: "text-emerald-700",
    };
    if (s === "upcoming") return {
        bg: "bg-slate-200",
        fill: "bg-slate-400",
        border: "border-slate-300",
        text: "text-slate-600",
    };
    if (s === "postponed") return {
        bg: "bg-yellow-200",
        fill: "bg-yellow-500",
        border: "border-yellow-400",
        text: "text-yellow-700",
    };
    // In Progress — color based on progress
    if (progress !== undefined && progress >= 80) return {
        bg: "bg-emerald-100",
        fill: "bg-emerald-500",
        border: "border-emerald-300",
        text: "text-emerald-700",
    };
    if (progress !== undefined && progress >= 40) return {
        bg: "bg-amber-100",
        fill: "bg-amber-500",
        border: "border-amber-300",
        text: "text-amber-700",
    };
    return {
        bg: "bg-blue-100",
        fill: "bg-blue-500",
        border: "border-blue-300",
        text: "text-blue-700",
    };
}

function getStatusBadgeClass(status?: string | null): string {
    const s = (status || "").trim().toLowerCase();
    if (s === "done" || s === "completed") return "bg-emerald-100 text-emerald-700";
    if (s === "delayed") return "bg-red-100 text-red-700 animate-pulse";
    if (s === "upcoming") return "bg-slate-100 text-slate-600";
    if (s === "postponed") return "bg-yellow-100 text-yellow-700";
    return "bg-blue-100 text-blue-700";
}

/** Single project row with its own progress fetch */
function ProjectGanttRow({
    project,
    ganttStart,
    totalDays,
    todayPosition,
    months,
    weeks,
    scrollMode,
    isFirst,
}: {
    project: Project;
    ganttStart: Date;
    totalDays: number;
    todayPosition: number | null;
    months: { label: string; position: number; width: number }[];
    weeks: { position: number }[];
    scrollMode: boolean;
    isFirst: boolean;
}) {
    const isKontraktual = (project.category || "kontraktual") !== "non-kontraktual";
    const { data: progress } = useProjectProgress(project.id);

    const latestProgress = progress && progress.length > 0
        ? [...progress].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
        : null;

    const actualProgress = latestProgress?.actualProgress ?? 0;
    const ewsStatus = progress !== undefined ? computeEWSStatus(project, latestProgress) : null;
    const ewsBadge = getEWSBadgeInfo(ewsStatus);

    // Parse as local dates to match startOfDay consistently
    const itemStart = project.startDate ? startOfDay(new Date(project.startDate)) : null;
    const itemEnd = project.endDate ? startOfDay(new Date(project.endDate)) : null;

    if (!itemStart || !itemEnd) return null;

    const startOffsetMs = itemStart.getTime() - ganttStart.getTime();
    // Add 1 day worth of ms to duration so it fully covers the end date
    const durationMs = (itemEnd.getTime() - itemStart.getTime()) + (24 * 60 * 60 * 1000);
    const left = (startOffsetMs / (totalDays * 24 * 60 * 60 * 1000)) * 100;
    const width = (durationMs / (totalDays * 24 * 60 * 60 * 1000)) * 100;

    const catColors = getCategoryColors(isKontraktual);
    const statusColors = getStatusColor(project.status, actualProgress);
    // Non-kontraktual uses purple tones; kontraktual uses status-based colors
    const colors = !isKontraktual ? { ...statusColors, bg: catColors.bg, fill: catColors.fill, border: catColors.border, text: catColors.text } : statusColors;

    return (
        <div className="flex items-stretch gap-0 group">
            {/* Label */}
            <div className="w-[320px] flex-shrink-0 pl-4 pr-3 text-right sticky left-0 z-20 bg-white group-hover:bg-gray-50/80 transition-colors py-1 border-r border-border/40 flex flex-col justify-center">
                <Link href={`/projects/${project.id}`}>
                    <span
                        className="text-xs font-medium text-gray-700 break-words whitespace-normal block cursor-pointer hover:text-primary transition-colors group-hover:text-primary leading-snug"
                        title={project.name}
                    >
                        {project.name}
                    </span>
                </Link>
                {project.projectTheme && (
                    <div className="flex items-center justify-end gap-1 mt-0.5 text-purple-600 font-medium text-[9px] truncate" title={project.projectTheme}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-tag"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
                        <span className="truncate">{project.projectTheme}</span>
                    </div>
                )}
                <div className="flex items-center justify-end gap-1.5 mt-0.5">
                    <span className={`px-1 py-0 rounded text-[8px] font-bold uppercase tracking-wider ${isKontraktual
                        ? "bg-primary/10 text-primary"
                        : "bg-purple-100 text-purple-600"
                        }`}>
                        {isKontraktual ? "K" : "NK"}
                    </span>
                    <span className={`px-1.5 py-0 rounded text-[9px] font-bold uppercase tracking-wider ${getStatusBadgeClass(project.status)}`}>
                        {project.status}
                    </span>
                    {isKontraktual && (
                        <span className="text-[10px] text-muted-foreground font-medium">
                            {actualProgress.toFixed(0)}%
                        </span>
                    )}
                    {ewsBadge && (
                        <span className={`px-1 py-0 rounded text-[8px] font-bold uppercase tracking-wider ${ewsBadge.className}`}>
                            {ewsBadge.label}
                        </span>
                    )}
                </div>
            </div>

            {/* Bar track */}
            <div className="flex-1 relative min-h-[36px] h-auto bg-muted/20 rounded border border-border/20">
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
                        {isFirst && (
                            <span className="absolute -top-5 -translate-x-1/2 text-[9px] font-bold text-red-500 whitespace-nowrap">
                                Hari ini
                            </span>
                        )}
                    </div>
                )}

                {/* Start Date label (inside bar track, left of project bar) */}
                <span
                    className="absolute top-1/2 -translate-y-1/2 text-[9px] font-bold text-gray-600 whitespace-nowrap z-10"
                    style={{ left: `max(2px, calc(max(40px, ${left}%) - 34px))` }}
                >
                    {format(itemStart, "dd MMM")}
                </span>
                {/* End Date label (inside bar track, right of project bar) */}
                <span
                    className="absolute top-1/2 -translate-y-1/2 text-[9px] font-bold text-gray-600 whitespace-nowrap z-10"
                    style={{ left: `calc(max(40px, ${left}%) + min(${Math.max(width, 0.8)}%, calc(100% - max(40px, ${left}%) - 40px)) + 4px)` }}
                >
                    {format(itemEnd, "dd MMM")}
                </span>

                {/* Project bar */}
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Link href={`/projects/${project.id}`}>
                            <div
                                className={`absolute top-1 bottom-1 rounded-sm ${colors.bg} border ${catColors.borderStyle} ${colors.border}
                                    transition-all duration-300 cursor-pointer shadow-sm
                                    hover:shadow-md hover:brightness-95 hover:scale-y-110 active:scale-y-100
                                    ${ewsStatus === 'kritis' ? 'gantt-bar-critical-glow' : ewsStatus === 'overdue' ? 'gantt-bar-overdue-glow' : ''}`}
                                style={{ left: `max(40px, ${left}%)`, width: `min(${Math.max(width, 0.8)}%, calc(100% - max(40px, ${left}%) - 40px))` }}
                            >
                                <div
                                    className={`h-full rounded-sm ${colors.fill} transition-all duration-700 opacity-80`}
                                    style={{ width: `${actualProgress}%` }}
                                />
                                {/* Progress label inside bar */}
                                {width > 4 && (
                                    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white drop-shadow-sm">
                                        {actualProgress.toFixed(0)}%
                                    </span>
                                )}
                                {/* Arrow icon on hover */}
                                <ExternalLink className="absolute right-1 top-1/2 -translate-y-1/2 w-3 h-3 text-white/0 group-hover:text-white/80 transition-colors" />
                            </div>
                        </Link>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs bg-white text-gray-800 border border-gray-200 shadow-lg max-w-[280px]">
                        <div className="space-y-1">
                            <div className="font-bold text-sm">{project.name}</div>
                            {project.projectTheme && (
                                <div className="flex items-center gap-1 text-purple-600 font-medium">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-tag"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
                                    {project.projectTheme}
                                </div>
                            )}
                            <div className="flex items-center gap-1.5">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${isKontraktual ? "bg-primary/10 text-primary" : "bg-purple-100 text-purple-600"}`}>
                                    {isKontraktual ? "Kontraktual" : "Non-Kontraktual"}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${getStatusBadgeClass(project.status)}`}>
                                    {project.status}
                                </span>
                            </div>
                            {project.vendorName && project.vendorName !== "-" && (
                                <div className="text-muted-foreground">Vendor: {project.vendorName}</div>
                            )}
                            <div>Progress: <span className="font-bold">{actualProgress.toFixed(1)}%</span></div>
                            {ewsBadge && (
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${ewsBadge.className}`}>{ewsBadge.label}</span>
                                    {latestProgress && isKontraktual && (
                                        <span className="text-[10px] text-muted-foreground">
                                            Deviasi: {(latestProgress.actualProgress - latestProgress.plannedProgress).toFixed(1)}%
                                        </span>
                                    )}
                                </div>
                            )}
                            <div>Mulai: {format(itemStart, "dd MMM yyyy")}</div>
                            <div>Selesai: {format(itemEnd, "dd MMM yyyy")}</div>
                            <div>Durasi: {durationMs / (24 * 60 * 60 * 1000)} hari</div>
                            {project.contractValue && (
                                <div className="text-muted-foreground text-[10px]">
                                    Nilai: {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", notation: "compact" }).format(project.contractValue)}
                                </div>
                            )}
                            <div className="pt-1 border-t border-border/30 text-primary text-[10px] font-medium">
                                Klik untuk melihat detail →
                            </div>
                        </div>
                    </TooltipContent>
                </Tooltip>
            </div>
        </div>
    );
}

/** Sortable wrapper that adds a drag handle to each ProjectGanttRow */
function SortableProjectRow(props: Parameters<typeof ProjectGanttRow>[0]) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: props.project.id });

    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        position: "relative",
        zIndex: isDragging ? 10 : undefined,
    };

    return (
        <div ref={setNodeRef} style={style} className="flex items-stretch min-h-0">
            {/* Drag handle */}
            <div
                {...attributes}
                {...listeners}
                className="flex-shrink-0 w-5 flex items-center justify-center cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-500 transition-colors"
                title="Drag untuk mengubah urutan"
            >
                <GripVertical className="w-3.5 h-3.5" />
            </div>
            {/* The actual gantt row */}
            <div className="flex-1 min-w-0">
                <ProjectGanttRow {...props} />
            </div>
        </div>
    );
}

const STORAGE_KEY = "gantt-project-order";

export default function DashboardGantt({ projects }: DashboardGanttProps) {
    const [scrollMode, setScrollMode] = useState(false);
    const ganttRef = useRef<HTMLDivElement>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );

    // Ordered project IDs — persisted in localStorage
    const [orderedIds, setOrderedIds] = useState<number[]>(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) return JSON.parse(stored) as number[];
        } catch { /* ignore */ }
        return [];
    });

    // Persist changes
    useEffect(() => {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(orderedIds)); } catch { /* ignore */ }
    }, [orderedIds]);

    const handleDragEnd = useCallback((event: DragEndEvent) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            setOrderedIds((prev) => {
                const oldIndex = prev.indexOf(active.id as number);
                const newIndex = prev.indexOf(over.id as number);
                if (oldIndex === -1 || newIndex === -1) return prev;
                return arrayMove(prev, oldIndex, newIndex);
            });
        }
    }, []);

    const handleExportPng = async () => {
        if (!ganttRef.current) return;
        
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
            link.download = `project-timeline-${format(new Date(), 'yyyyMMdd')}.png`;
            link.href = dataUrl;
            link.click();
        } catch (err) {
            console.error('Export failed:', err);
        }
    };

    // Filter to only projects with start and end dates
    const validProjects = useMemo(() =>
        projects.filter(p => p.startDate && p.endDate),
        [projects]
    );

    const handleSort = useCallback((type: "start_date" | "end_date" | "status" | "duration") => {
        const sorted = [...validProjects].sort((a, b) => {
            if (type === "start_date") {
                return new Date(a.startDate!).getTime() - new Date(b.startDate!).getTime();
            }
            if (type === "end_date") {
                return new Date(a.endDate!).getTime() - new Date(b.endDate!).getTime();
            }
            if (type === "status") {
                return (a.status || '').localeCompare(b.status || '');
            }
            if (type === "duration") {
                const durA = new Date(a.endDate!).getTime() - new Date(a.startDate!).getTime();
                const durB = new Date(b.endDate!).getTime() - new Date(b.startDate!).getTime();
                return durA - durB;
            }
            return 0;
        });
        setOrderedIds(sorted.map(p => p.id));
    }, [validProjects]);

    // Apply user-defined order; new projects not in saved list go at the end
    const displayProjects = useMemo(() => {
        const validIds = validProjects.map(p => p.id);
        // Merge: keep saved order for known IDs, append new ones
        const merged = [
            ...orderedIds.filter(id => validIds.includes(id)),
            ...validIds.filter(id => !orderedIds.includes(id)),
        ];
        // Sync orderedIds lazily if new projects appeared
        return merged
            .map(id => validProjects.find(p => p.id === id)!)
            .filter(Boolean);
    }, [validProjects, orderedIds]);

    // Keep orderedIds in sync when validProjects change (new / deleted projects)
    useEffect(() => {
        const validIds = validProjects.map(p => p.id);
        setOrderedIds(prev => {
            const kept = prev.filter(id => validIds.includes(id));
            const added = validIds.filter(id => !prev.includes(id));
            if (added.length === 0 && kept.length === prev.length) return prev;
            return [...kept, ...added];
        });
    }, [validProjects]);

    const { ganttStart, totalDays, todayPosition, months, weeks } = useMemo(() => {
        if (validProjects.length === 0) {
            return { ganttStart: new Date(), totalDays: 1, todayPosition: null, months: [], weeks: [] };
        }

        let earliest = startOfDay(new Date(validProjects[0].startDate!));
        let latest = startOfDay(new Date(validProjects[0].endDate!));

        for (const p of validProjects) {
            const s = startOfDay(new Date(p.startDate!));
            const e = startOfDay(new Date(p.endDate!));
            if (s < earliest) earliest = s;
            if (e > latest) latest = e;
        }

        const ganttStart = startOfDay(earliest);
        const ganttEnd = startOfDay(latest);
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

        return { ganttStart, totalDays, todayPosition, months, weeks };
    }, [validProjects]);

    if (validProjects.length === 0) {
        return null; // Don't render anything if no datable projects
    }

    const detailMinWidth = `${Math.max(600, months.length * 140)}px`;

    return (
        <Card className="border-border/50 shadow-md">
            <CardHeader className="pb-3 bg-gradient-to-r from-primary/5 to-transparent border-b border-border/10">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <CardTitle className="text-base font-bold flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-primary" />
                            Project Timeline Overview
                            <span className="text-xs font-normal text-muted-foreground ml-1">
                                ({validProjects.length} proyek)
                            </span>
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
                    <div className="flex items-center gap-1">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors px-2 py-1 rounded-md hover:bg-muted/50">
                                    <ArrowUpDown className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Sort by</span>
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="text-xs bg-white min-w-[140px] shadow-md border-border/60">
                                <DropdownMenuItem onClick={() => handleSort("start_date")} className="text-xs cursor-pointer py-2">
                                    Start Date
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleSort("end_date")} className="text-xs cursor-pointer py-2">
                                    End Date
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleSort("status")} className="text-xs cursor-pointer py-2">
                                    Status
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleSort("duration")} className="text-xs cursor-pointer py-2">
                                    Jumlah Hari
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <button
                            onClick={handleExportPng}
                            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors px-2 py-1 rounded-md hover:bg-muted/50"
                            title="Export sebagai gambar PNG"
                        >
                            <Download className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Export</span>
                        </button>
                    </div>
                </div>
            </CardHeader>
            <CardContent className="pt-4 px-2 sm:px-6">
                <div ref={ganttRef} className={scrollMode ? "overflow-x-auto" : ""}>
                    {/* Month labels - same flex structure as project rows */}
                    <div className="flex items-center gap-0" style={{ minWidth: scrollMode ? detailMinWidth : undefined }}>
                        <div className="w-5 flex-shrink-0 sticky left-0 z-30 bg-white" />
                        <div className="w-[320px] flex-shrink-0 sticky left-0 z-30 bg-white" />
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

                    {/* Project rows — sortable */}
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={displayProjects.map(p => p.id)}
                            strategy={verticalListSortingStrategy}
                        >
                            <div className="space-y-1.5" style={{ minWidth: scrollMode ? detailMinWidth : undefined }}>
                                {displayProjects.map((project, idx) => (
                                    <SortableProjectRow
                                        key={project.id}
                                        project={project}
                                        ganttStart={ganttStart}
                                        totalDays={totalDays}
                                        todayPosition={todayPosition}
                                        months={months}
                                        weeks={weeks}
                                        scrollMode={scrollMode}
                                        isFirst={idx === 0}
                                    />
                                ))}
                            </div>
                        </SortableContext>
                    </DndContext>

                    {/* Legend - same flex structure as project rows */}
                    <div className="flex items-center gap-0 mt-4 pt-3 border-t border-border/30" style={{ minWidth: scrollMode ? detailMinWidth : undefined }}>
                        <div className="w-[320px] flex-shrink-0 sticky left-0 z-30 bg-white" />
                        <div className="flex-1 flex flex-wrap items-center gap-3">
                            {/* Category legends */}
                            <div className="flex items-center gap-1.5 pr-2 border-r border-border/40">
                                <div className="w-3 h-3 rounded-sm bg-blue-100 border border-solid border-blue-300" />
                                <span className="text-[10px] font-semibold text-primary">Kontraktual</span>
                            </div>
                            <div className="flex items-center gap-1.5 pr-2 border-r border-border/40">
                                <div className="w-3 h-3 rounded-sm bg-purple-100 border border-dashed border-purple-300" />
                                <span className="text-[10px] font-semibold text-purple-600">Non-K</span>
                            </div>
                            {/* Status legends */}
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-blue-100 border border-blue-300" />
                                <span className="text-[10px] text-muted-foreground">In Progress</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-emerald-200 border border-emerald-400" />
                                <span className="text-[10px] text-muted-foreground">Done</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-red-200 border border-red-400" />
                                <span className="text-[10px] text-muted-foreground">Delay</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-slate-200 border border-slate-300" />
                                <span className="text-[10px] text-muted-foreground">Upcoming</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-yellow-200 border border-yellow-400" />
                                <span className="text-[10px] text-muted-foreground">Postponed</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-px h-3 bg-red-400" />
                                <span className="text-[10px] text-muted-foreground">Hari ini</span>
                            </div>
                            <div className="h-3 w-px bg-border/40" />
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-red-100 border border-red-300 animate-critical-blink" />
                                <span className="text-[10px] text-red-600 font-medium">Kritis</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-300" />
                                <span className="text-[10px] text-amber-600 font-medium">Waspada</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="w-3 h-3 rounded-sm bg-orange-100 border border-orange-300 animate-overdue-blink" />
                                <span className="text-[10px] text-orange-600 font-medium">Overdue</span>
                            </div>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
