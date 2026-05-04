import { useState } from "react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { authFetch } from "@/lib/queryClient";
import { useWorkItems, useUpdateProject } from "@/hooks/use-projects";
import { useToast } from "@/hooks/use-toast";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, TrendingUp, AlertTriangle, ShieldCheck, Lock } from "lucide-react";
import { format } from "date-fns";
import { isProjectDelayed } from "@/lib/utils";

interface UpdateProgressDialogProps {
    projectId: number;
    isNonKontraktual?: boolean;
    projectEndDate?: string | null;
    projectStatus?: string | null;
}

export default function UpdateProgressDialog({ projectId, isNonKontraktual = false, projectEndDate, projectStatus }: UpdateProgressDialogProps) {
    const [open, setOpen] = useState(false);
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const { data: workItems, isLoading } = useWorkItems(projectId);
    const updateProject = useUpdateProject();
    const todayDate = format(new Date(), "yyyy-MM-dd");
    
    const isLockedByDelay = isProjectDelayed(projectEndDate, projectStatus);

    // Bypass lock state
    const [bypassUnlocked, setBypassUnlocked] = useState(false);
    const [bypassPassword, setBypassPassword] = useState("");
    const [bypassLoading, setBypassLoading] = useState(false);
    const [showBypassInput, setShowBypassInput] = useState(false);

    // Effective lock: locked by delay AND not bypassed
    const effectiveLock = isLockedByDelay && !bypassUnlocked;

    // Max allowed date for progress when bypass is active
    const maxProgressDate = isLockedByDelay && bypassUnlocked && projectEndDate
        ? projectEndDate.split('T')[0]
        : todayDate;

    // Local state to track changes before saving
    const [updates, setUpdates] = useState<Record<number, number>>({});
    const [progressDate, setProgressDate] = useState(todayDate);

    // For non-kontraktual: simple progress input
    const [simpleComments, setSimpleComments] = useState("");
    const [kontraktualComments, setKontraktualComments] = useState(""); // For Kontraktual description

    const handleOpenChange = (nextOpen: boolean) => {
        setOpen(nextOpen);
        if (nextOpen) {
            // When bypass active and delayed, default to endDate instead of today
            if (isLockedByDelay && projectEndDate) {
                setProgressDate(projectEndDate.split('T')[0]);
            } else {
                setProgressDate(todayDate);
            }
        } else {
            // Reset bypass state when dialog closes
            setBypassUnlocked(false);
            setBypassPassword("");
            setShowBypassInput(false);
        }
    };

    const handleBypassVerify = async () => {
        if (!bypassPassword.trim()) {
            toast({ title: "Error", description: "Password harus diisi.", variant: "destructive" });
            return;
        }
        setBypassLoading(true);
        try {
            const res = await authFetch("/api/auth/verify-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password: bypassPassword }),
            });
            const data = await res.json();
            if (data.valid) {
                setBypassUnlocked(true);
                setShowBypassInput(false);
                setBypassPassword("");
                // Set default date to endDate when bypass is activated
                if (projectEndDate) {
                    setProgressDate(projectEndDate.split('T')[0]);
                }
                toast({ title: "🔓 Berhasil", description: "Lock dibuka. Anda dapat update progress hingga tanggal akhir kontrak." });
            } else {
                toast({ title: "Error", description: "Password salah.", variant: "destructive" });
            }
        } catch {
            toast({ title: "Error", description: "Gagal memverifikasi password.", variant: "destructive" });
        } finally {
            setBypassLoading(false);
        }
    };

    const updateProgress = useMutation({
        mutationFn: async ({ id, progress, date }: { id: number; progress: number; date: string }) => {
            const url = buildUrl(api.workItems.update.path, { id });
            const res = await authFetch(url, {
                method: api.workItems.update.method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ progress, date }),
            });
            if (!res.ok) throw new Error("Failed to update");
            return res.json();
        },
        onSuccess: () => {
            // Invalidate both work items and progress logs to refresh the dashboard
            queryClient.invalidateQueries({ queryKey: [api.workItems.list.path, projectId] });
            queryClient.invalidateQueries({ queryKey: [api.progress.list.path, projectId] });
            queryClient.invalidateQueries({ queryKey: [api.projects.list.path] }); // Update main list too
        }
    });

    // For non-kontraktual and Contractual: direct progress log creation
    const createProgressLog = useMutation({
        mutationFn: async ({ progress, comments, date }: { progress: number; comments: string; date: string }) => {
            const url = buildUrl(api.progress.create.path, { id: projectId });
            const res = await authFetch(url, {
                method: api.progress.create.method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    date,
                    plannedProgress: progress, // fallback
                    actualProgress: progress,
                    comments
                }),
            });
            if (!res.ok) throw new Error("Failed to create progress log");
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: [api.progress.list.path, projectId] });
            queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
        }
    });

    const handleSliderChange = (id: number, val: number[]) => {
        setUpdates(prev => ({ ...prev, [id]: val[0] }));
    };

    const handleCheckboxChange = (id: number, checked: boolean) => {
        setUpdates(prev => ({ ...prev, [id]: checked ? 100 : 0 }));
    };

    const handleSave = async () => {
        try {
            if (!progressDate) {
                toast({
                    title: "Error",
                    description: "Tanggal progress wajib diisi.",
                    variant: "destructive"
                });
                return;
            }

            // Process all updates in parallel
            const promises = Object.entries(updates).map(([id, progress]) =>
                updateProgress.mutateAsync({ id: Number(id), progress, date: progressDate })
            );

            await Promise.all(promises);

            // For checklist, we also need to update the overall project progress log
            // Calculate total based on new state
            let finalOverallProgress = 0;

            if (isNonKontraktual && workItems && workItems.length > 0) {
                const currentStatuses = workItems.map(item => {
                    // Use updated value if exists, otherwise current
                    const val = updates[item.id] !== undefined ? updates[item.id] : item.currentProgress;
                    return val === 100;
                });
                const checkedCount = currentStatuses.filter(Boolean).length;
                const newProgress = (checkedCount / workItems.length) * 100;
                finalOverallProgress = newProgress;

                await createProgressLog.mutateAsync({
                    progress: newProgress,
                    comments: simpleComments || `Updated checklist: ${checkedCount}/${workItems.length} items completed`,
                    date: progressDate
                });
            } else if (!isNonKontraktual && workItems && workItems.length > 0) {
                // Calculate overall progress for Kontraktual
                const totalProgress = workItems.reduce((acc, item) => {
                    const currentP = updates[item.id] !== undefined ? updates[item.id] : item.currentProgress;
                    return acc + (currentP * (item.weight / 100));
                }, 0);
                finalOverallProgress = totalProgress;

                await createProgressLog.mutateAsync({
                    progress: totalProgress,
                    comments: kontraktualComments || "Progress Update",
                    date: progressDate
                });
            }

            // Auto-update project status to Done if reaching 100%
            if (finalOverallProgress >= 100 && projectStatus?.toLowerCase() !== 'done') {
                await updateProject.mutateAsync({ id: projectId, data: { status: "Done" } });
            }

            toast({ title: "Berhasil", description: "Progress berhasil diperbarui." });
            setOpen(false);
            setUpdates({});
            setSimpleComments("");
            setKontraktualComments("");
            setProgressDate(todayDate);
        } catch (error) {
            toast({
                title: "Error",
                description: "Gagal memperbarui beberapa item.",
                variant: "destructive"
            });
        }
    };

    const totalCurrentWeighted = workItems
        ? workItems.reduce((acc, item) => {
            const currentP = updates[item.id] !== undefined ? updates[item.id] : item.currentProgress;
            return acc + (currentP * (item.weight / 100));
        }, 0)
        : 0;

    // Calculate checklist progress for Non-Kontraktual
    const checklistProgress = (() => {
        if (!workItems || workItems.length === 0) return 0;
        const totalItems = workItems.length;
        const checkedItems = workItems.filter(item => {
            const val = updates[item.id] !== undefined ? updates[item.id] : item.currentProgress;
            return val >= 100; // Considering 100 as checked
        }).length;
        return (checkedItems / totalItems) * 100;
    })();

    // Ensure stable display order: chronological by startDate, then by DB id
    const sortedWorkItems = workItems ? [...workItems].sort((a, b) => {
        const dateA = new Date(a.startDate || "").getTime() || 0;
        const dateB = new Date(b.startDate || "").getTime() || 0;
        if (dateA !== dateB) return dateA - dateB;
        return a.id - b.id;
    }) : [];

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button className={`gap-2 shadow-sm text-white ${isNonKontraktual
                    ? 'bg-orange-500 hover:bg-orange-600'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}>
                    <TrendingUp className="w-4 h-4" />
                    Update Progress
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-2xl font-display">
                        {isNonKontraktual ? 'Update Progress' : 'Update Work Items'}
                    </DialogTitle>
                    <p className="text-sm text-muted-foreground">
                        {isNonKontraktual
                            ? 'Masukkan persentase progress dan keterangan pekerjaan.'
                            : 'Update the progress of individual work items. The total project progress will be calculated automatically.'
                        }
                    </p>
                </DialogHeader>

                <div className="mt-4 space-y-2">
                    {isLockedByDelay && (
                        <div className={`mb-4 px-4 py-3 rounded-lg flex items-start gap-3 ${bypassUnlocked
                            ? 'bg-amber-50 border border-amber-200 text-amber-700'
                            : 'bg-red-50 border border-red-200 text-red-700'
                        }`}>
                            {bypassUnlocked ? (
                                <ShieldCheck className="w-5 h-5 text-amber-500 mt-0.5" />
                            ) : (
                                <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5" />
                            )}
                            <div className="text-sm flex-1">
                                {bypassUnlocked ? (
                                    <>
                                        <p className="font-bold">🔓 Lock Dibuka — Mode Bypass Aktif</p>
                                        <p className="opacity-90 mt-1">Anda dapat update progress dengan tanggal maksimal <strong>{projectEndDate?.split('T')[0]}</strong> (tanggal akhir kontrak).</p>
                                    </>
                                ) : (
                                    <>
                                        <p className="font-bold">Pekerjaan Terkunci (Delay)</p>
                                        <p className="opacity-90 mt-1">Pekerjaan ini telah melewati masa kontrak dan belum berstatus "Done". Silakan buat Addendum untuk memperpanjang waktu pelaksanaan, atau bypass lock di bawah.</p>

                                        {!showBypassInput ? (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="mt-3 gap-2 border-red-300 text-red-700 hover:bg-red-100 hover:text-red-800"
                                                onClick={() => setShowBypassInput(true)}
                                            >
                                                <Lock className="w-3.5 h-3.5" />
                                                Update Progress Anyway
                                            </Button>
                                        ) : (
                                            <div className="mt-3 flex gap-2 items-end">
                                                <div className="flex-1">
                                                    <Label className="text-xs text-red-600 mb-1 block">Masukkan Password Admin</Label>
                                                    <Input
                                                        type="password"
                                                        placeholder="Password..."
                                                        value={bypassPassword}
                                                        onChange={(e) => setBypassPassword(e.target.value)}
                                                        onKeyDown={(e) => e.key === 'Enter' && handleBypassVerify()}
                                                        className="h-8 text-sm border-red-200 bg-white"
                                                        autoFocus
                                                    />
                                                </div>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-8 bg-red-600 hover:bg-red-700 text-white"
                                                    onClick={handleBypassVerify}
                                                    disabled={bypassLoading}
                                                >
                                                    {bypassLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Verifikasi"}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-8 text-red-600"
                                                    onClick={() => { setShowBypassInput(false); setBypassPassword(""); }}
                                                >
                                                    Batal
                                                </Button>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    )}
                    <Label htmlFor="progressDate">Tanggal Progress</Label>
                    <Input
                        id="progressDate"
                        type="date"
                        value={progressDate}
                        max={maxProgressDate}
                        onChange={(e) => setProgressDate(e.target.value)}
                        disabled={effectiveLock}
                    />
                    {isLockedByDelay && bypassUnlocked && (
                        <p className="text-xs text-amber-600 mt-1">⚠️ Tanggal dibatasi maksimal sampai akhir kontrak ({projectEndDate?.split('T')[0]})</p>
                    )}
                </div>

                {isNonKontraktual ? (
                    <div className="space-y-6 mt-4">
                        <div className="bg-purple-50 border border-purple-100 p-6 rounded-lg text-center">
                            <div className="text-5xl font-bold text-purple-500 mb-2">
                                {checklistProgress.toFixed(0)}%
                            </div>
                            <div className="text-sm text-purple-600">
                                {workItems ? (
                                    <span>
                                        {workItems.filter(item => (updates[item.id] !== undefined ? updates[item.id] : item.currentProgress) >= 100).length}
                                        {' '}dari {workItems.length} pekerjaan selesai
                                    </span>
                                ) : 'Progress Saat Ini'}
                            </div>
                        </div>

                        <div className="space-y-3">
                            <Label>Checklist Pekerjaan</Label>
                            {isLoading ? (
                                <Loader2 className="w-6 h-6 animate-spin mx-auto text-purple-500" />
                            ) : !workItems || workItems.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center italic border p-4 rounded-lg bg-muted/20">
                                    Belum ada daftar pekerjaan.
                                </p>
                            ) : (
                                <div className="space-y-2 max-h-[300px] overflow-y-auto border rounded-md p-2">
                                    {sortedWorkItems.map((item) => {
                                        const isChecked = (updates[item.id] !== undefined ? updates[item.id] : item.currentProgress) >= 100;
                                        return (
                                            <div key={item.id} className={`flex items-start gap-3 p-3 rounded-md transition-colors ${isChecked ? 'bg-purple-50 border border-purple-100' : 'bg-white hover:bg-gray-50 border border-transparent'}`}>
                                                <Checkbox
                                                    id={`task-${item.id}`}
                                                    checked={isChecked}
                                                    onCheckedChange={(checked) => handleCheckboxChange(item.id, checked === true)}
                                                    className="mt-1 data-[state=checked]:bg-purple-500 data-[state=checked]:border-purple-500"
                                                    disabled={effectiveLock}
                                                />
                                                <Label htmlFor={`task-${item.id}`} className={`text-sm cursor-pointer leading-relaxed ${isChecked ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                                                    {item.name}
                                                </Label>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label>Catatan Tambahan (Opsional)</Label>
                            <Textarea
                                value={simpleComments}
                                onChange={(e) => setSimpleComments(e.target.value)}
                                placeholder="Keterangan tambahan..."
                                className="h-20"
                                disabled={effectiveLock}
                            />
                        </div>

                        <div className="flex justify-end gap-3 pt-4 border-t">
                            <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
                            <Button
                                onClick={handleSave}
                                disabled={updateProgress.isPending || createProgressLog.isPending || effectiveLock}
                                className="bg-purple-500 hover:bg-purple-600"
                            >
                                {(updateProgress.isPending || createProgressLog.isPending) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                Simpan Perubahan
                            </Button>
                        </div>
                    </div>
                ) : (
                    <>
                        {isLoading ? (
                            <div className="py-8 flex justify-center">
                                <Loader2 className="w-8 h-8 animate-spin text-primary" />
                            </div>
                        ) : !workItems || workItems.length === 0 ? (
                            <div className="py-8 text-center text-muted-foreground">
                                No work items found for this project. Please edit the project to add work items.
                            </div>
                        ) : (
                            <div className="space-y-6 mt-4">
                                <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-lg flex justify-between items-center">
                                    <div>
                                        <h4 className="font-bold text-emerald-800">Project Total Progress</h4>
                                        <p className="text-xs text-emerald-600">Calculated based on weighted average</p>
                                    </div>
                                    <div className="text-3xl font-bold text-emerald-700">
                                        {totalCurrentWeighted.toFixed(2)}%
                                    </div>
                                </div>

                                <div className="space-y-4 divide-y">
                                    {sortedWorkItems.map((item) => {
                                        const currentVal = updates[item.id] !== undefined ? updates[item.id] : item.currentProgress;
                                        return (
                                            <div key={item.id} className="pt-4 first:pt-0 space-y-3">
                                                <div className="flex justify-between items-start">
                                                    <div>
                                                        <h5 className="font-semibold text-sm">{item.name}</h5>
                                                        <p className="text-xs text-muted-foreground">
                                                            Weight: {item.weight}% • Schedule: {item.startDate || '-'} to {item.endDate || '-'}
                                                        </p>
                                                    </div>
                                                    <div className="text-right">
                                                        <span className="font-bold text-lg">{currentVal}%</span>
                                                        <div className="text-xs text-muted-foreground">
                                                            Contribution: +{((currentVal * item.weight) / 100).toFixed(2)}%
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex gap-4 items-center">
                                                    <Slider
                                                        value={[currentVal]}
                                                        max={100}
                                                        step={1}
                                                        className="flex-1"
                                                        onValueChange={(val) => handleSliderChange(item.id, val)}
                                                        disabled={effectiveLock}
                                                    />
                                                    <Input
                                                        type="number"
                                                        value={currentVal}
                                                        onChange={(e) => handleSliderChange(item.id, [Number(e.target.value)])}
                                                        className="w-16 h-8 text-sm"
                                                        min={0}
                                                        max={100}
                                                        disabled={effectiveLock}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="space-y-2 pt-4 border-t">
                                    <Label>Keterangan Progress (Ditampilkan di History)</Label>
                                    <Textarea
                                        value={kontraktualComments}
                                        onChange={(e) => setKontraktualComments(e.target.value)}
                                        placeholder="Jelaskan pekerjaan yang telah diselesaikan progesnya..."
                                        className="h-20"
                                        disabled={effectiveLock}
                                    />
                                </div>

                                <div className="flex justify-end gap-3 pt-4 border-t">
                                    <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                                    <Button
                                        onClick={handleSave}
                                        disabled={Number(Object.keys(updates).length) === 0 || updateProgress.isPending || effectiveLock}
                                    >
                                        {updateProgress.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                        Save Updates
                                    </Button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
