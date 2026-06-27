import { useParams } from "wouter";
import { useMemo, useState } from "react";
import { useProject, useProjectProgress, useDeleteProject, useWorkItems, useDeleteProgressLog, useLocations } from "@/hooks/use-projects";
import Navigation from "@/components/Navigation";
import SCurveChart from "@/components/SCurveChart";
import UpdateProgressDialog from "@/components/UpdateProgressDialog";

import GanttChart from "@/components/GanttChart";
import { Loader2, ArrowLeft, Calendar, DollarSign, MapPin, Trash2, CheckCircle2, Pencil, FileX, Tag } from "lucide-react";
import { Link, useLocation } from "wouter";
import { format, parseISO, startOfDay, differenceInCalendarDays } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { isProjectDelayed } from "@/lib/utils";

import MapComponent from "@/components/MapComponent";
import AddAddendumDialog from "@/components/AddAddendumDialog";
import ProjectDialog from "@/components/ProjectDialog";
import { useQuery } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { authFetch } from "@/lib/queryClient";
import { type ProjectAddendum, type ProgressLog } from "@shared/schema";
import EditProgressLogDialog from "@/components/EditProgressLogDialog";
import { History, FileText, User } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { calculatePlannedSCurveProgress } from "@/lib/scurve";

function normalizeStatus(status?: string | null): string {
  if (!status) return "";
  const normalized = status.trim().toLowerCase();
  if (normalized === "completed") return "done";
  return normalized;
}

function isDelayedStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "delayed";
}

function isDoneStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "done";
}

function isUpcomingStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "upcoming";
}

function isPostponedStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "postponed";
}

function getStatusBadgeClass(status?: string | null): string {
  if (isDoneStatus(status)) return "bg-green-100 text-green-700";
  if (isDelayedStatus(status)) return "bg-red-100 text-red-700";
  if (isUpcomingStatus(status)) return "bg-slate-100 text-slate-700";
  if (isPostponedStatus(status)) return "bg-yellow-100 text-yellow-700";
  return "bg-blue-100 text-blue-700";
}

function HistoryPopover({ projectId }: { projectId: number }) {
  const { data: addendums } = useQuery<ProjectAddendum[]>({
    queryKey: [api.addendums.list.path, projectId],
    queryFn: async () => {
      const res = await authFetch(buildUrl(api.addendums.list.path, { id: projectId }));
      if (!res.ok) throw new Error("Failed to fetch addendums");
      return res.json();
    }
  });

  if (!addendums || addendums.length === 0) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="h-6 w-6 rounded-full hover:bg-muted" title="View Contract History">
          <History className="h-3 w-3 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0 bg-white shadow-lg border border-border" align="end">
        <div className="bg-muted/10 p-3 border-b border-border/10 font-medium text-xs text-muted-foreground">
          Contract Addendum History
        </div>
        <div className="max-h-[300px] overflow-y-auto">
          {addendums.map((item, i) => (
            <div key={item.id} className="p-3 border-b border-border/10 last:border-0 hover:bg-muted/5">
              <div className="flex justify-between items-start mb-1">
                <span className="font-bold text-xs">Addendum #{addendums.length - i}</span>
                <span className="text-[10px] text-muted-foreground bg-muted/20 px-1.5 py-0.5 rounded">
                  {format(new Date(item.date), 'MMM d, yyyy')}
                </span>
              </div>
              <div className="space-y-1">
                <div className="text-xs">
                  <span className="text-muted-foreground">No:</span> {item.contractNumber}
                </div>
                <div className="text-xs">
                  <span className="text-muted-foreground">Val:</span> {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(item.contractValue)}
                </div>
                <div className="text-xs">
                  <span className="text-muted-foreground">End:</span> {format(new Date(item.endDate), 'MMM d, yyyy')}
                </div>
                {item.description && (
                  <p className="text-[10px] text-muted-foreground italic mt-1 border-t border-border/10 pt-1">
                    "{item.description}"
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function ProjectDetail() {
  const params = useParams();
  const id = Number(params.id);
  const [, setLocation] = useLocation();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<ProgressLog | null>(null);
  const [logToDelete, setLogToDelete] = useState<ProgressLog | null>(null);
  const deleteLog = useDeleteProgressLog();

  const handleConfirmDeleteLog = () => {
    if (logToDelete && project) {
      deleteLog.mutate({ id: logToDelete.id, projectId: project.id }, {
        onSuccess: () => setLogToDelete(null)
      });
    }
  };

  const { data: project, isLoading: pLoading } = useProject(id);
  const { data: allLocations } = useLocations();
  const { data: progress, isLoading: lLoading } = useProjectProgress(id);
  const { data: workItems } = useWorkItems(id);
  const deleteProject = useDeleteProject();

  // Fetch addendums for main display
  const { data: addendums } = useQuery<ProjectAddendum[]>({
    queryKey: [api.addendums.list.path, id],
    queryFn: async () => {
      if (!id) return [];
      const res = await authFetch(buildUrl(api.addendums.list.path, { id }));
      if (!res.ok) throw new Error("Failed to fetch addendums");
      return res.json();
    },
    enabled: !!id
  });

  const canonicalProgress = useMemo(() => {
    if (!progress || progress.length === 0) return [] as ProgressLog[];

    const sorted = [...progress].sort((a, b) => {
      const dateDelta = new Date(a.date).getTime() - new Date(b.date).getTime();
      if (dateDelta !== 0) return dateDelta;
      return a.id - b.id;
    });

    const byDay = new Map<string, ProgressLog>();
    for (const log of sorted) {
      const dayKey = format(startOfDay(parseISO(log.date)), "yyyy-MM-dd");
      if (!byDay.has(dayKey)) {
        byDay.set(dayKey, log);
      }
    }

    return Array.from(byDay.values());
  }, [progress]);

  const latestAddendum = addendums && addendums.length > 0 ? addendums[0] : null;

  if (pLoading || lLoading) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center flex-col gap-4">
        <h1 className="text-2xl font-bold">Project Not Found</h1>
        <Link href="/"><Button>Go Home</Button></Link>
      </div>
    );
  }

  const handleDelete = () => {
    deleteProject.mutate(id, {
      onSuccess: () => setLocation("/")
    });
  };

  const latestProgress = canonicalProgress.length > 0
    ? canonicalProgress[canonicalProgress.length - 1]
    : null;

  // Check category
  const isKontraktual = (project.category || 'kontraktual') === 'kontraktual';

  // Time calculations only for kontraktual projects with dates (inclusive)
  const today = startOfDay(new Date());
  const contractDuration = (project.startDate && project.endDate)
    ? Math.max(
      0,
      differenceInCalendarDays(
        startOfDay(parseISO(project.endDate)),
        startOfDay(parseISO(project.startDate))
      ) + 1
    )
    : 0;

  const daysElapsed = project.startDate
    ? Math.max(0, differenceInCalendarDays(today, startOfDay(parseISO(project.startDate))) + 1)
    : 0;
  const remainingDays = contractDuration - daysElapsed; // Allow negative for overdue
  const timeProgress = contractDuration > 0
    ? Math.min(100, (Math.min(daysElapsed, contractDuration) / contractDuration) * 100)
    : 0;

  // Time Progress Color Logic
  let timeStatusColor = "text-accent";
  let timeBarColor = "bg-accent";
  const isDone = isDoneStatus(project.status);

  if (isDone) {
    timeStatusColor = "text-emerald-600 font-extrabold";
    timeBarColor = "bg-emerald-600";
  } else if (remainingDays < 0) {
    timeStatusColor = "text-red-700 font-extrabold";
    timeBarColor = "bg-red-700";
  } else if (remainingDays <= 5) {
    timeStatusColor = "text-red-600";
    timeBarColor = "bg-red-600";
  } else if (remainingDays <= 10) {
    timeStatusColor = "text-orange-600";
    timeBarColor = "bg-orange-600";
  } else if (remainingDays <= 20) {
    timeStatusColor = "text-amber-600";
    timeBarColor = "bg-amber-600";
  } else if (remainingDays <= 30) {
    timeStatusColor = "text-yellow-600";
    timeBarColor = "bg-yellow-600";
  }

  const scheduleStartDay = project.startDate ? startOfDay(parseISO(project.startDate)) : null;
  const scheduleEndDay = project.endDate ? startOfDay(parseISO(project.endDate)) : null;
  const latestLogDay = latestProgress ? startOfDay(parseISO(latestProgress.date)) : null;
  const progressReferenceDay = latestLogDay
    ? (latestLogDay < today ? latestLogDay : today)
    : today;

  const plannedAtReference = scheduleStartDay && scheduleEndDay
    ? calculatePlannedSCurveProgress(progressReferenceDay, scheduleStartDay, scheduleEndDay)
    : 0;
  const actualAtReference = latestProgress?.actualProgress ?? 0;
  const deviation = actualAtReference - plannedAtReference;
  const isOnTrack = deviation >= 0;
  const plannedForDate = (dateValue: string) => {
    if (!scheduleStartDay || !scheduleEndDay) return 0;
    return calculatePlannedSCurveProgress(startOfDay(parseISO(dateValue)), scheduleStartDay, scheduleEndDay);
  };

  // Non-Kontraktual Project Layout
  if (!isKontraktual) {
    return (
      <div className="min-h-screen bg-muted/30 pb-20">
        <Navigation />
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <div className="mb-8">
            <button 
              onClick={() => window.history.back()} 
              className="group inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary mb-6 transition-all duration-200 bg-white/50 hover:bg-white px-3 py-1.5 rounded-full border border-transparent hover:border-primary/20 shadow-sm hover:shadow"
            >
              <div className="bg-primary/10 text-primary p-1 rounded-full group-hover:bg-primary group-hover:text-white transition-colors">
                <ArrowLeft className="w-3.5 h-3.5" />
              </div>
              Back to Dashboard
            </button>

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <FileX className="w-6 h-6 text-purple-600" />
                  <h1 className="text-3xl font-display font-bold text-gray-900">{project.name}</h1>
                  <span className="px-2 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-600">
                    Non-Kontraktual
                  </span>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${getStatusBadgeClass(project.status)}`}>
                    {project.status}
                  </span>
                </div>
                {project.projectTheme && (
                  <div className="flex items-center gap-2 mt-2 text-sm text-purple-600 font-medium bg-purple-50 px-2 py-1 rounded-md inline-flex w-fit">
                    <Tag className="w-3.5 h-3.5" />
                    {project.projectTheme}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="icon" className="shadow-sm">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Hapus Proyek?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Tindakan ini tidak dapat dibatalkan. Semua data proyek akan dihapus permanen.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Batal</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">Hapus</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <Button variant="outline" size="icon" className="shadow-sm border-purple-200 hover:bg-purple-50 hover:text-purple-600" onClick={() => setEditDialogOpen(true)}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <UpdateProgressDialog projectId={project.id} isNonKontraktual projectEndDate={project.endDate} projectStatus={project.status} />
              </div>
            </div>
            {project && (
              <ProjectDialog
                open={editDialogOpen}
                onOpenChange={setEditDialogOpen}
                project={{
                  ...project,
                  workItems: workItems || []
                }}
              />
            )}
          </div>

          {/* Main Content for Non-Kontraktual — Single Column */}
          <div className="space-y-6">
            {/* 1. Detail Pekerjaan */}
            <Card className="border-purple-200 shadow-md">
              <CardHeader className="bg-purple-50 border-b border-purple-100">
                <CardTitle className="text-lg flex items-center gap-2">
                  <FileText className="w-5 h-5 text-purple-500" />
                  Detail Pekerjaan
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <p className="text-gray-700 whitespace-pre-wrap">
                  {project.description || "Belum ada keterangan."}
                </p>

                {/* Schedule Info */}
                {project.startDate && project.endDate && (
                  <div className="pt-3 border-t border-purple-100">
                    <div className="flex items-center gap-1.5 mb-2">
                      <Calendar className="w-3.5 h-3.5 text-purple-500" />
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Jadwal Pelaksanaan</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <div className="text-[10px] text-muted-foreground">Mulai</div>
                        <div className="text-sm font-semibold">{format(new Date(project.startDate), 'dd MMM yyyy')}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">Selesai</div>
                        <div className="text-sm font-semibold">{format(new Date(project.endDate), 'dd MMM yyyy')}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">Durasi</div>
                        <div className="text-sm font-semibold">{contractDuration} Hari</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub Pekerjaan table inline */}
                {workItems && workItems.length > 0 && (
                  <div className="pt-3 border-t border-purple-100">
                    <div className="flex items-center gap-1.5 mb-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-purple-500" />
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Sub Pekerjaan</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-purple-100 bg-purple-50/50">
                            <th className="py-2 px-3 font-semibold text-muted-foreground text-left text-xs uppercase w-8">#</th>
                            <th className="py-2 px-3 font-semibold text-muted-foreground text-left text-xs uppercase">Nama</th>
                            <th className="py-2 px-3 font-semibold text-muted-foreground text-left text-xs uppercase">Bobot</th>
                            <th className="py-2 px-3 font-semibold text-muted-foreground text-left text-xs uppercase">Progress</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-purple-50">
                          {workItems.map((item, idx) => (
                            <tr key={item.id} className="hover:bg-purple-50/30 transition-colors">
                              <td className="py-2 px-3 text-muted-foreground text-xs">{idx + 1}</td>
                              <td className="py-2 px-3 font-medium">{item.name}</td>
                              <td className="py-2 px-3">
                                <span className="text-xs font-bold bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">{item.weight}%</span>
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 flex-1 max-w-[80px] overflow-hidden rounded-full bg-gray-100">
                                    <div className="h-full bg-purple-400 transition-all duration-500" style={{ width: `${item.currentProgress || 0}%` }} />
                                  </div>
                                  <span className="text-xs font-medium text-purple-600">{(item.currentProgress || 0).toFixed(0)}%</span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Riwayat Progress inline */}
                {canonicalProgress.length > 0 && (
                  <div className="pt-3 border-t border-purple-100">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold mb-2">Riwayat Progress</div>
                    <div className="space-y-2 max-h-[250px] overflow-y-auto">
                      {[...canonicalProgress].sort((a, b) => {
                        const dateDelta = new Date(b.date).getTime() - new Date(a.date).getTime();
                        if (dateDelta !== 0) return dateDelta;
                        return a.id - b.id;
                      }).map((log) => (
                        <div key={log.id} className="flex items-center gap-3 p-2 rounded-md border border-border/50 bg-muted/10">
                          <div className="flex-1">
                            <div className="text-xs text-muted-foreground font-semibold">
                              {format(new Date(log.date), 'MMM d, yyyy')}
                            </div>
                            {log.comments && (
                              <p className="text-sm text-gray-600">{log.comments}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Button variant="ghost" size="icon" className="h-6 w-6 hover:bg-purple-100" onClick={() => setEditingLog(log)}>
                              <Pencil className="w-3 h-3 text-purple-600" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 hover:bg-red-100" onClick={() => setLogToDelete(log)}>
                              <Trash2 className="w-3 h-3 text-red-600" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 2. Progress Timeline (Gantt Chart) */}
            {workItems && workItems.length > 0 && (
              <GanttChart
                workItems={workItems}
                projectStartDate={project.startDate ?? undefined}
                projectEndDate={project.endDate ?? undefined}
              />
            )}

            {/* 3. Lokasi Pekerjaan */}
            <Card className="overflow-hidden border-purple-200 shadow-md">
              <CardHeader className="bg-purple-50 border-b border-purple-100">
                <CardTitle className="text-lg flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-purple-500" />
                  Lokasi Pekerjaan
                </CardTitle>
              </CardHeader>
              {project.address && (
                <div className="px-4 py-2 text-xs text-muted-foreground bg-purple-50/50 border-b border-purple-100 flex flex-col gap-1">
                  <span className="font-medium text-gray-700">{project.address}</span>
                  <span className="font-mono text-[10px] text-muted-foreground/70">
                    Lat: {project.latitude.toFixed(6)}, Long: {project.longitude.toFixed(6)}
                  </span>
                </div>
              )}
              <div className="h-[400px]">
                <MapComponent
                  projects={[project]}
                  locations={allLocations}
                  center={[project.latitude, project.longitude]}
                  zoom={14}
                  className="h-full w-full"
                  minimal
                />
              </div>
            </Card>
          </div>
        </main>

        {/* Delete Progress Log AlertDialog for Non-Kontraktual */}
        <AlertDialog open={!!logToDelete} onOpenChange={(open) => !open && setLogToDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Hapus Progress Log?</AlertDialogTitle>
              <AlertDialogDescription>
                Apakah Anda yakin ingin menghapus log progress ini? Tindakan ini tidak dapat dibatalkan.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmDeleteLog} className="bg-red-600 hover:bg-red-700">
                Hapus
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Edit Progress Log Dialog for Non-Kontraktual */}
        <EditProgressLogDialog
          log={editingLog}
          open={!!editingLog}
          onOpenChange={(open) => !open && setEditingLog(null)}
          isNonKontraktual={true}
        />
      </div>
    );
  }

  // Kontraktual Project Layout (existing)
  return (
    <div className="min-h-screen bg-muted/30 pb-20">
      <Navigation />

      <main className="w-full py-8">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
          <div className="mb-8">
          <button 
            onClick={() => window.history.back()} 
            className="group inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary mb-6 transition-all duration-200 bg-white/50 hover:bg-white px-3 py-1.5 rounded-full border border-transparent hover:border-primary/20 shadow-sm hover:shadow"
          >
            <div className="bg-primary/10 text-primary p-1 rounded-full group-hover:bg-primary group-hover:text-white transition-colors">
              <ArrowLeft className="w-3.5 h-3.5" />
            </div>
            Back to Dashboard
          </button>

          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-3xl font-display font-bold text-gray-900">{project.name}</h1>
                <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${getStatusBadgeClass(project.status)}`}>
                  {project.status}
                </span>
              </div>
              {project.projectTheme && (
                <div className="flex items-center gap-2 mb-2 text-sm text-primary font-medium bg-primary/5 px-2 py-1 rounded-md inline-flex w-fit border border-primary/10">
                  <Tag className="w-3.5 h-3.5" />
                  {project.projectTheme}
                </div>
              )}
              <p className="text-muted-foreground max-w-2xl">{project.description}</p>
            </div>

            <div className="flex items-center gap-3">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="icon" className="shadow-sm">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This action cannot be undone. This will permanently delete the project and all its progress data.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">Delete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <Button variant="outline" size="icon" className="shadow-sm" onClick={() => setEditDialogOpen(true)}>
                <Pencil className="w-4 h-4" />
              </Button>

              {isKontraktual && <AddAddendumDialog project={project} />}
              <UpdateProgressDialog projectId={project.id} projectEndDate={project.endDate} projectStatus={project.status} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
          <Card className="lg:col-span-2 overflow-hidden border-primary/10">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 bg-primary/5">
              <CardTitle className="text-base font-bold">Overall Progress</CardTitle>
              <div className="text-right">
                <span className="text-2xl font-bold text-primary">{actualAtReference.toFixed(1)}%</span>
                <span className="text-xs text-muted-foreground ml-2">vs {plannedAtReference.toFixed(1)}% Planned</span>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-5">
                <div className="h-4 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-1000 ${!latestProgress ? 'bg-gray-300' :
                      isOnTrack ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    style={{ width: `${actualAtReference}%` }}
                  />
                </div>
                <div className="flex justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-sm bg-emerald-500" />
                    <span className="text-muted-foreground">Actual Progress</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-sm bg-blue-400 opacity-30" />
                    <span className="text-muted-foreground">Planned Schedule</span>
                  </div>
                </div>

                <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Latest Update: {latestProgress ? format(new Date(latestProgress.date), 'dd MMM yyyy') : "-"}
                    </span>
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isOnTrack
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-red-100 text-red-700'
                      }`}>
                      {isOnTrack ? 'On Track' : 'Behind'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 text-center sm:grid-cols-3">
                    <div className="rounded-md border border-border/40 bg-white p-2">
                      <div className="text-[10px] uppercase text-muted-foreground">Actual</div>
                      <div className="text-sm font-bold text-primary">{actualAtReference.toFixed(1)}%</div>
                    </div>
                    <div className="rounded-md border border-border/40 bg-white p-2">
                      <div className="text-[10px] uppercase text-muted-foreground">Planned</div>
                      <div className="text-sm font-bold text-blue-600">{plannedAtReference.toFixed(1)}%</div>
                    </div>
                    <div className="rounded-md border border-border/40 bg-white p-2">
                      <div className="text-[10px] uppercase text-muted-foreground">Deviasi</div>
                      <div className={`text-sm font-bold ${deviation >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {deviation >= 0 ? "+" : ""}{deviation.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {latestProgress?.comments && (
                    <p className="mt-3 border-t border-border/50 pt-2 text-xs italic text-gray-600">
                      "{latestProgress.comments}"
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-accent/10">
            <CardHeader className="pb-2 bg-accent/5">
              <CardTitle className="text-base font-bold">Time Progress</CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="text-center mb-4">
                <div className={`text-3xl font-bold ${timeStatusColor}`}>
                  {isDone ? "Done" : (remainingDays < 0 ? Math.abs(remainingDays) : remainingDays)}
                </div>
                <div className={`text-xs uppercase tracking-wider font-semibold ${isDone ? "text-emerald-600" : (remainingDays < 0 ? "text-red-600" : "text-muted-foreground")}`}>
                  {isDone ? "Project Completed" : (remainingDays < 0 ? "Days Overdue" : "Days Remaining")}
                </div>
              </div>
              <div className="space-y-2">
                <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div className={`h-full ${timeBarColor} transition-all duration-1000`} style={{ width: `${timeProgress}%` }} />
                </div>
                <div className="flex justify-between text-[10px] font-bold text-muted-foreground uppercase">
                  <span>{isDone ? "" : `Day ${daysElapsed}`}</span>
                  <span>Total {contractDuration} Days</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
        </div> {/* End top constrained section */}

        {/* S-Curve Chart - Full Width */}
        <div className="mb-10 w-full px-2 sm:px-4">
          <div className="bg-white rounded-xl shadow-sm border border-border/50 p-4">
            <SCurveChart
              data={canonicalProgress}
              height={420}
              startDate={project.startDate ?? undefined}
              endDate={project.endDate ?? undefined}
            />
          </div>
        </div>

        {/* Progress Timeline (Gantt Chart) */}
        <div className="mb-10 w-full px-2 sm:px-4 overflow-x-auto">
          <div className="bg-white rounded-xl shadow-sm border border-border/50 p-4 min-w-[800px]">
            <GanttChart
              workItems={workItems || []}
              projectStartDate={project.startDate ?? undefined}
              projectEndDate={project.endDate ?? undefined}
            />
          </div>
        </div>

        {/* Two Column Grid: Project Info, Map */}
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          {/* Project Overview Card - Compact */}
          <Card className="overflow-hidden border-border/50 shadow-md">
            <CardHeader className="pb-2 bg-muted/10 border-b border-border/10">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-primary" /> Contract Details
                </CardTitle>
                <HistoryPopover projectId={project.id} />
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* Addendum Reason Display */}
              {latestAddendum && latestAddendum.description && (
                <div className="bg-amber-50 p-2 rounded border border-amber-100 mb-1">
                  <div className="text-[10px] uppercase tracking-wide text-amber-700/70 mb-0.5">Addendum Reason</div>
                  <div className="text-xs text-amber-900 font-medium line-clamp-2" title={latestAddendum.description}>
                    "{latestAddendum.description}"
                  </div>
                </div>
              )}

              {/* Contract Value */}
              <div>
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Current Value</div>
                <div className={`font-bold font-mono text-primary ${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(project.contractValue ?? 0).length > 18
                  ? 'text-sm'
                  : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(project.contractValue ?? 0).length > 14
                    ? 'text-base'
                    : 'text-lg'
                  }`}>
                  {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(project.contractValue ?? 0)}
                </div>
              </div>

              {/* Nama Penyedia */}
              <div>
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Nama Penyedia</div>
                <div className="text-sm font-medium flex items-center gap-1">
                  <User className="w-3 h-3 text-muted-foreground" />
                  {project.vendorName || "-"}
                </div>
              </div>

              {/* Tema Proyek */}
              {project.projectTheme && (
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Tema Proyek</div>
                  <div className="text-sm font-medium flex items-center gap-1">
                    <Tag className="w-3 h-3 text-muted-foreground" />
                    {project.projectTheme}
                  </div>
                </div>
              )}

              {/* Contract Number */}
              <div>
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Contract No.</div>
                <div className="text-sm font-medium flex items-center gap-1">
                  <FileText className="w-3 h-3 text-muted-foreground" />
                  {project.contractNumber}
                </div>
              </div>

              {/* Schedule */}
              <div className="pt-3 border-t border-border/30">
                <div className="flex items-center gap-1.5 mb-2">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Schedule</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Start</div>
                    <div className="text-sm font-semibold">{format(new Date(project.startDate ?? new Date()), 'MMM d, yyyy')}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">End</div>
                    <div className="text-sm font-semibold">{format(new Date(project.endDate ?? new Date()), 'MMM d, yyyy')}</div>
                  </div>
                </div>
                <div className="mt-2 text-xs text-muted-foreground">
                  <span className="font-medium">{contractDuration}</span> days
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Map Card */}
          <Card className="overflow-hidden border-border/50 shadow-md">
            <CardHeader className="pb-2 bg-muted/10 border-b border-border/10">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary" /> Project Location
              </CardTitle>
            </CardHeader>
            <div className="px-4 py-3 text-xs text-muted-foreground bg-muted/20 border-b border-border/10 flex flex-col gap-2">
              <div>
                <span className="block text-[10px] uppercase font-bold text-muted-foreground mb-0.5">Alamat Lengkap</span>
                <span className="font-medium text-gray-700 block">{project.address || "Alamat belum tersedia"}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-muted-foreground mb-0.5">Koordinat GPS</span>
                <span className="font-mono text-xs text-primary bg-primary/5 px-1.5 py-0.5 rounded inline-block">
                  {project.latitude.toFixed(6)}, {project.longitude.toFixed(6)}
                </span>
              </div>
            </div>
            <div className="h-[220px]">
              <MapComponent
                projects={[project]}
                locations={allLocations}
                center={[project.latitude, project.longitude]}
                zoom={13}
                className="h-full w-full"
                minimal
              />
            </div>
          </Card>

        </div>

        {/* Sub-Pekerjaan (Work Items) Table - Full Width */}
        {workItems && workItems.length > 0 && (
          <Card className="mb-8">
            <CardHeader className="pb-2 bg-muted/10 border-b border-border/10">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-primary" /> Sub-Pekerjaan
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/20">
                      <th className="py-2 px-4 font-semibold text-muted-foreground text-left text-xs uppercase w-8">#</th>
                      <th className="py-2 px-4 font-semibold text-muted-foreground text-left text-xs uppercase">Nama Pekerjaan</th>
                      <th className="py-2 px-4 font-semibold text-muted-foreground text-left text-xs uppercase">Bobot</th>
                      <th className="py-2 px-4 font-semibold text-muted-foreground text-left text-xs uppercase">Tanggal Mulai</th>
                      <th className="py-2 px-4 font-semibold text-muted-foreground text-left text-xs uppercase">Tanggal Selesai</th>
                      <th className="py-2 px-4 font-semibold text-muted-foreground text-left text-xs uppercase">Durasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {workItems.map((item, idx) => {
                      const durasi = (item.startDate && item.endDate)
                        ? Math.floor((new Date(item.endDate).getTime() - new Date(item.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1
                        : null;
                      return (
                        <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                          <td className="py-3 px-4 text-muted-foreground text-xs">{idx + 1}</td>
                          <td className="py-3 px-4 font-medium">{item.name}</td>
                          <td className="py-3 px-4">
                            <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">{item.weight}%</span>
                          </td>
                          <td className="py-3 px-4 text-xs">{item.startDate ? format(new Date(item.startDate), 'dd MMM yyyy') : '-'}</td>
                          <td className="py-3 px-4 text-xs">{item.endDate ? format(new Date(item.endDate), 'dd MMM yyyy') : '-'}</td>
                          <td className="py-3 px-4">
                            {durasi !== null ? (
                              <span className="text-xs font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200">{durasi} Hari</span>
                            ) : <span className="text-muted-foreground text-xs">-</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Progress History Table - Full Width */}
        <Card>
          <CardHeader>
            <CardTitle>Progress History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="py-3 px-2 font-medium text-muted-foreground">Date</th>
                    <th className="py-3 px-2 font-medium text-muted-foreground">Planned %</th>
                    <th className="py-3 px-2 font-medium text-muted-foreground">Actual %</th>
                    <th className="py-3 px-2 font-medium text-muted-foreground">Variance</th>
                    <th className="py-3 px-2 font-medium text-muted-foreground">Comments</th>
                    <th className="py-3 px-2 font-medium text-muted-foreground w-[100px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[...canonicalProgress].sort((a, b) => {
                    const dateDelta = new Date(b.date).getTime() - new Date(a.date).getTime();
                    if (dateDelta !== 0) return dateDelta;
                    return a.id - b.id;
                  }).map((log) => {
                    const plannedValue = plannedForDate(log.date);
                    const variance = log.actualProgress - plannedValue;
                    return (
                      <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-2">{format(new Date(log.date), 'MMM d, yyyy')}</td>
                        <td className="py-3 px-2 font-medium">{plannedValue.toFixed(1)}%</td>
                        <td className="py-3 px-2 font-bold">{log.actualProgress.toFixed(1)}%</td>
                        <td className={`py-3 px-2 font-bold ${variance >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {variance > 0 ? '+' : ''}{variance.toFixed(1)}%
                        </td>
                        <td className="py-3 px-2 text-muted-foreground truncate max-w-[200px]">{log.comments}</td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingLog(log)}>
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-red-50" onClick={() => setLogToDelete(log)}>
                              <Trash2 className="w-4 h-4 text-red-500" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {canonicalProgress.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted-foreground">
                        No progress logs yet. Click "Update Progress" to add one.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        </div>
      </main>
      {project && (
        <ProjectDialog
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          project={{
            ...project,
            workItems: workItems || []
          }}
        />
      )}
      <EditProgressLogDialog
        log={editingLog}
        open={!!editingLog}
        onOpenChange={(open) => !open && setEditingLog(null)}
      />

      <AlertDialog open={!!logToDelete} onOpenChange={(open) => !open && setLogToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Data Progress?</AlertDialogTitle>
            <AlertDialogDescription>
              Apakah Anda yakin ingin menghapus data progress tanggal {logToDelete && format(new Date(logToDelete.date), 'dd MMM yyyy')}?
              <br />
              <span className="text-red-500 font-semibold text-xs mt-2 block">
                Perhatian: Menghapus data paling baru akan mengembalikan status proyek ke data sebelumnya.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDeleteLog} className="bg-red-600 hover:bg-red-700">
              {deleteLog.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
