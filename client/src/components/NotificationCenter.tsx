import { useMemo } from "react";
import { Link } from "wouter";
import { Bell, AlertTriangle, Clock, ArrowRight, CheckCircle2 } from "lucide-react";
import { differenceInCalendarDays } from "date-fns";
import { type Project } from "@shared/schema";
import { useProjects, useProjectProgress } from "@/hooks/use-projects";
import { computeEWSStatus, getContractDaysRemaining, CONTRACT_WARNING_DAYS, type EWSStatus } from "@/lib/ews";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";

type NotificationItem = {
  projectId: number;
  projectName: string;
  type: 'kontrak_habis' | 'kontrak_segera' | 'kritis' | 'overdue';
  message: string;
  daysInfo: string | null;
  priority: number; // lower = more urgent
};

/**
 * Lightweight component that computes EWS for a single project and reports it.
 */
function ProjectNotificationScanner({
  project,
  onNotifications,
}: {
  project: Project;
  onNotifications: (projectId: number, items: NotificationItem[]) => void;
}) {
  const { data: progress } = useProjectProgress(project.id);

  const latestProgress = useMemo(() => {
    if (!progress || progress.length === 0) return null;
    return [...progress].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    )[0];
  }, [progress]);

  useMemo(() => {
    if (progress === undefined) return; // still loading

    const items: NotificationItem[] = [];
    const ewsStatus = computeEWSStatus(project, latestProgress);
    const daysRemaining = getContractDaysRemaining(project);

    if (ewsStatus === 'kontrak_habis') {
      items.push({
        projectId: project.id,
        projectName: project.name,
        type: 'kontrak_habis',
        message: 'Kontrak telah berakhir',
        daysInfo: daysRemaining !== null ? `${Math.abs(daysRemaining)} hari lalu` : null,
        priority: 1,
      });
    }

    if (ewsStatus === 'kritis') {
      const deviation = latestProgress
        ? (latestProgress.actualProgress - latestProgress.plannedProgress).toFixed(1)
        : '0';
      items.push({
        projectId: project.id,
        projectName: project.name,
        type: 'kritis',
        message: `Deviasi kritis (${deviation}%)`,
        daysInfo: daysRemaining !== null ? `Sisa ${daysRemaining} hari` : null,
        priority: 2,
      });
    }

    if (ewsStatus === 'kontrak_segera') {
      items.push({
        projectId: project.id,
        projectName: project.name,
        type: 'kontrak_segera',
        message: 'Kontrak segera berakhir',
        daysInfo: daysRemaining !== null ? `${daysRemaining} hari lagi` : null,
        priority: 3,
      });
    }

    if (ewsStatus === 'overdue') {
      items.push({
        projectId: project.id,
        projectName: project.name,
        type: 'overdue',
        message: 'Proyek telah melewati batas waktu',
        daysInfo: daysRemaining !== null ? `${Math.abs(daysRemaining)} hari lalu` : null,
        priority: 4,
      });
    }

    onNotifications(project.id, items);
  }, [project, latestProgress, progress]);

  return null;
}

const TYPE_CONFIG: Record<NotificationItem['type'], {
  icon: typeof AlertTriangle;
  iconClass: string;
  bgClass: string;
  borderClass: string;
}> = {
  kontrak_habis: {
    icon: AlertTriangle,
    iconClass: 'text-red-600',
    bgClass: 'bg-red-50 hover:bg-red-100/80',
    borderClass: 'border-l-red-500',
  },
  kritis: {
    icon: AlertTriangle,
    iconClass: 'text-red-500',
    bgClass: 'bg-red-50/50 hover:bg-red-100/60',
    borderClass: 'border-l-red-400',
  },
  kontrak_segera: {
    icon: Clock,
    iconClass: 'text-orange-600',
    bgClass: 'bg-orange-50 hover:bg-orange-100/80',
    borderClass: 'border-l-orange-400',
  },
  overdue: {
    icon: Clock,
    iconClass: 'text-orange-500',
    bgClass: 'bg-orange-50/50 hover:bg-orange-100/60',
    borderClass: 'border-l-orange-300',
  },
};

export default function NotificationCenter() {
  const { data: projects = [] } = useProjects();

  // Only scan active (non-done) projects
  const activeProjects = useMemo(
    () =>
      projects.filter((p) => {
        const s = (p.status || '').trim().toLowerCase();
        return s !== 'done' && s !== 'completed';
      }),
    [projects]
  );

  // Collect notifications from all scanners
  const notificationMap = useMemo(() => new Map<number, NotificationItem[]>(), []);

  const handleNotifications = useMemo(
    () => (projectId: number, items: NotificationItem[]) => {
      notificationMap.set(projectId, items);
    },
    [notificationMap]
  );

  // Flatten and sort notifications
  const allNotifications = useMemo(() => {
    const flat: NotificationItem[] = [];
    notificationMap.forEach((items) => flat.push(...items));
    return flat.sort((a, b) => a.priority - b.priority);
  }, [notificationMap, activeProjects]); // re-compute when projects change

  const totalCount = allNotifications.length;

  return (
    <>
      {/* Hidden scanners */}
      {activeProjects.map((p) => (
        <ProjectNotificationScanner
          key={p.id}
          project={p}
          onNotifications={handleNotifications}
        />
      ))}

      <Popover>
        <PopoverTrigger asChild>
          <button
            className="relative flex items-center justify-center rounded-lg p-2 text-gray-500 transition-all duration-200 hover:bg-primary/10 hover:text-primary"
            title="Notifikasi"
          >
            <Bell className="h-5 w-5" />
            {totalCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-sm animate-in zoom-in-50">
                {totalCount > 99 ? '99+' : totalCount}
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          className="w-[380px] rounded-xl border border-slate-200/80 bg-white/95 p-0 shadow-xl backdrop-blur-md"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-slate-800">Notifikasi</span>
            </div>
            {totalCount > 0 && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                {totalCount} peringatan
              </span>
            )}
          </div>

          {/* Content */}
          {totalCount === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-400" />
              <p className="text-sm font-medium text-slate-600">
                Tidak ada notifikasi saat ini
              </p>
              <p className="text-xs text-slate-400">
                Semua proyek dalam kondisi aman
              </p>
            </div>
          ) : (
            <ScrollArea className="max-h-[400px]">
              <div className="divide-y divide-slate-100">
                {allNotifications.map((item, idx) => {
                  const config = TYPE_CONFIG[item.type];
                  const Icon = config.icon;

                  return (
                    <Link
                      key={`${item.projectId}-${item.type}-${idx}`}
                      href={`/projects/${item.projectId}`}
                    >
                      <div
                        className={`flex cursor-pointer items-start gap-3 border-l-[3px] px-4 py-3 transition-colors ${config.bgClass} ${config.borderClass}`}
                      >
                        <div className="mt-0.5 flex-shrink-0">
                          <Icon className={`h-4 w-4 ${config.iconClass}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {item.projectName}
                          </p>
                          <p className="text-xs text-slate-600">{item.message}</p>
                          {item.daysInfo && (
                            <p className="mt-0.5 text-[11px] font-medium text-slate-400">
                              {item.daysInfo}
                            </p>
                          )}
                        </div>
                        <ArrowRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-slate-300" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}
