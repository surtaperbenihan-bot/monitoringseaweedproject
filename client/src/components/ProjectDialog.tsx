import { useState, useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertProjectSchema, type InsertProject, type WorkItem, type Project } from "@shared/schema";
import { useCreateProject, useUpdateProject } from "@/hooks/use-projects";
import { useToast } from "@/hooks/use-toast";
import { authFetch } from "@/lib/queryClient";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, Trash2, FileX, AlertTriangle, Lock, ShieldCheck } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { z } from "zod";
import { MapContainer, TileLayer, Marker, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import PolygonDrawer, { GeomanControls } from "./PolygonDrawer";
import { isProjectDelayed } from "@/lib/utils";

// Form schema definition - dynamic based on category
const formSchema = insertProjectSchema.extend({
    latitude: z.string().or(z.number()).transform(val => Number(val)),
    longitude: z.string().or(z.number()).transform(val => Number(val)),
    address: z.string().optional(),
    contractValue: z.string().or(z.number()).transform(val => Number(val)).optional(),
    category: z.enum(['kontraktual', 'non-kontraktual']).default('kontraktual'),
    workItems: z.array(z.object({
        id: z.number().optional(), // Added ID for editing
        name: z.string().min(1, "Name is required"),
        weight: z.string().or(z.number()).transform(val => Number(val)),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
    })).optional(),
    geometry: z.string().nullable().optional(),
});

type FormValues = z.infer<typeof formSchema>;

const PROJECT_STATUS_OPTIONS = ["Upcoming", "Done", "Delayed", "In Progress"] as const;
type ProjectStatusOption = typeof PROJECT_STATUS_OPTIONS[number];

// Fix for default Leaflet icons
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: markerIcon2x,
    iconUrl: markerIcon,
    shadowUrl: markerShadow,
});

function LocationMarker({ onLocationSelect, initialPosition }: { onLocationSelect: (lat: number, lng: number) => void, initialPosition?: L.LatLngExpression }) {
    const [position, setPosition] = useState<L.LatLng | null>(initialPosition ? L.latLng(initialPosition as [number, number]) : null);

    const map = useMapEvents({
        click(e: any) {
            setPosition(e.latlng);
            onLocationSelect(e.latlng.lat, e.latlng.lng);
            map.flyTo(e.latlng, map.getZoom());
        },
    });

    return position === null ? null : (
        <Marker position={position} />
    );
}

// Helper component for formatted number input
const FormattedNumberInput = ({
    value,
    onChange,
    ...props
}: {
    value: string | number;
    onChange: (val: string) => void;
} & React.ComponentProps<typeof Input>) => {
    const [displayValue, setDisplayValue] = useState("");

    useEffect(() => {
        if (value) {
            setDisplayValue(new Intl.NumberFormat("id-ID").format(Number(value)));
        } else {
            setDisplayValue("");
        }
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const numericVal = e.target.value.replace(/\./g, "");
        if (numericVal === "" || !isNaN(Number(numericVal))) {
            onChange(numericVal);
            if (numericVal !== "") {
                setDisplayValue(new Intl.NumberFormat("id-ID").format(Number(numericVal)));
            } else {
                setDisplayValue("");
            }
        }
    };

    return <Input {...props} value={displayValue} onChange={handleChange} />;
};

interface ProjectDialogProps {
    project?: Project & { workItems?: WorkItem[] };
    trigger?: React.ReactNode;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}

function toDateInputValue(value?: string | null): string {
    if (!value) return "";
    const trimmed = value.trim();
    const directMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (directMatch) return directMatch[1];

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toISOString().slice(0, 10);
}

function buildEqualWeights(totalItems: number): number[] {
    if (totalItems <= 0) return [];
    const base = Math.floor((100 / totalItems) * 100) / 100;
    const weights = Array.from({ length: totalItems }, () => base);
    const currentTotal = Number((base * totalItems).toFixed(2));
    const remainder = Number((100 - currentTotal).toFixed(2));
    weights[weights.length - 1] = Number((weights[weights.length - 1] + remainder).toFixed(2));
    return weights;
}

function normalizeProjectStatus(status?: string | null): ProjectStatusOption {
    if (!status) return "In Progress";
    const normalized = status.trim().toLowerCase();
    if (normalized === "completed") return "Done";
    if (normalized === "upcoming") return "Upcoming";
    if (normalized === "done") return "Done";
    if (normalized === "delayed") return "Delayed";
    if (normalized === "in progress") return "In Progress";
    return "In Progress";
}

export default function ProjectDialog({ project, trigger, open: controlledOpen, onOpenChange }: ProjectDialogProps) {
    const [internalOpen, setInternalOpen] = useState(false);
    const [isResolvingAddress, setIsResolvingAddress] = useState(false);
    const [geometry, setGeometry] = useState<string | null>(null);
    const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
    const setOpen = onOpenChange || setInternalOpen;

    const { toast } = useToast();
    const createProject = useCreateProject();
    const updateProject = useUpdateProject();

    const isEditMode = !!project;
    const isLockedByDelay = isEditMode && isProjectDelayed(project?.endDate, project?.status);

    // Bypass lock state
    const [bypassUnlocked, setBypassUnlocked] = useState(false);
    const [bypassPassword, setBypassPassword] = useState("");
    const [bypassLoading, setBypassLoading] = useState(false);
    const [showBypassInput, setShowBypassInput] = useState(false);

    // Effective lock: locked by delay AND not bypassed
    const effectiveLock = isLockedByDelay && !bypassUnlocked;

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
                toast({ title: "🔓 Berhasil", description: "Lock dibuka. Anda dapat mengedit project ini." });
            } else {
                toast({ title: "Error", description: "Password salah.", variant: "destructive" });
            }
        } catch {
            toast({ title: "Error", description: "Gagal memverifikasi password.", variant: "destructive" });
        } finally {
            setBypassLoading(false);
        }
    };

    const form = useForm<FormValues>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            status: normalizeProjectStatus("In Progress"),
            category: "kontraktual",
            latitude: -2.5,  // Default center Indonesia
            longitude: 118.0,
            vendorName: "",
            contractNumber: "",
            workItems: [],
        },
    });

    // Reset form when project data changes or dialog opens
    useEffect(() => {
        if (isOpen) {
            if (project) {
                form.reset({
                    name: project.name,
                    description: project.description || "",
                    latitude: project.latitude,
                    longitude: project.longitude,
                    address: project.address || "",
                    status: normalizeProjectStatus(project.status),
                    category: (project.category || "kontraktual") as "kontraktual" | "non-kontraktual",
                    contractValue: project.contractValue || undefined,
                    vendorName: project.vendorName || "",
                    contractNumber: project.contractNumber || "",
                    startDate: toDateInputValue(project.startDate),
                    endDate: toDateInputValue(project.endDate),
                    geometry: project.geometry || null,
                    workItems: project.workItems?.slice().sort((a, b) => {
                        const dateA = new Date(a.startDate || "").getTime() || 0;
                        const dateB = new Date(b.startDate || "").getTime() || 0;
                        if (dateA !== dateB) return dateA - dateB;
                        // Provide stable sort fallback
                        if (!a.id && !b.id) return 0;
                        if (!a.id) return 1;
                        if (!b.id) return -1;
                        return a.id - b.id;
                    }).map(item => ({
                        id: item.id,
                        name: item.name,
                        weight: item.weight,
                        startDate: toDateInputValue(item.startDate) || undefined,
                        endDate: toDateInputValue(item.endDate) || undefined
                    })) || []
                });
                setGeometry(project.geometry || null);
            } else {
                form.reset({
                    status: normalizeProjectStatus("In Progress"),
                    category: "kontraktual",
                    latitude: -2.5,
                    longitude: 118.0,
                    vendorName: "",
                    contractNumber: "",
                    workItems: [],
                    geometry: null,
                });
                setGeometry(null);
            }
            // Reset bypass state when dialog opens
            setBypassUnlocked(false);
            setBypassPassword("");
            setShowBypassInput(false);
        }
    }, [isOpen, project, form]);

    // Watch category for conditional rendering
    const selectedCategory = form.watch("category");
    const isKontraktual = selectedCategory === "kontraktual";

    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "workItems"
    });

    const watchWorkItems = form.watch("workItems") || [];
    const totalWeight = watchWorkItems.reduce((acc, curr) => acc + (Number(curr.weight) || 0), 0);
    const checklistWeightsPreview = buildEqualWeights(watchWorkItems.length);
    const currentLatitude = form.watch("latitude");
    const currentLongitude = form.watch("longitude");

    const onSubmit = (data: FormValues) => {
        // Add geometry to data
        data.geometry = geometry;
        data.status = normalizeProjectStatus(data.status);

        // Common mandatory validation
        const errors: string[] = [];
        if (!data.name?.trim()) errors.push("Nama Pekerjaan wajib diisi");
        if (!data.startDate) errors.push("Tanggal Mulai wajib diisi");
        if (!data.endDate) errors.push("Tanggal Selesai wajib diisi");

        if (data.category === 'kontraktual') {
            // Kontraktual mandatory fields
            if (!data.vendorName?.trim()) errors.push("Nama Penyedia wajib diisi");
            if (!data.contractNumber?.trim()) errors.push("Nomor Kontrak wajib diisi");
            if (!data.contractValue) errors.push("Nilai Kontrak wajib diisi");
            if (data.workItems && data.workItems.length > 0 && totalWeight !== 100) {
                errors.push(`Total bobot harus 100%. Saat ini: ${totalWeight}%`);
            }
        } else {
            // Non-kontraktual mandatory fields
            if (!data.workItems || data.workItems.length === 0) {
                errors.push("Sub Pekerjaan wajib diisi minimal 1 item");
            } else if (data.workItems.some(item => !item.name?.trim())) {
                errors.push("Semua nama Sub Pekerjaan wajib diisi");
            }
        }

        if (errors.length > 0) {
            toast({
                title: "Validasi Gagal",
                description: errors.join(", "),
                variant: "destructive"
            });
            return;
        }

        if (data.category !== 'kontraktual') {
            // Clear contract-only fields (but keep dates for timeline)
            data.contractValue = undefined;
            data.contractNumber = undefined;
            data.vendorName = undefined;

            // Handle Sub Pekerjaan -> Convert to Work Items with Equal Weight
            if (data.workItems && data.workItems.length > 0) {
                const equalWeights = buildEqualWeights(data.workItems.length);
                data.workItems = data.workItems.map(item => ({
                    ...item,
                    weight: equalWeights.shift() || 0,
                    startDate: data.startDate || new Date().toISOString(),
                    endDate: data.endDate || new Date().toISOString()
                }));
            }
        }

        // Auto-sort work items chronologically by startDate before saving
        if (data.workItems && data.workItems.length > 0) {
            data.workItems.sort((a, b) => {
                const dateA = new Date(a.startDate || "").getTime() || 0;
                const dateB = new Date(b.startDate || "").getTime() || 0;
                if (dateA !== dateB) return dateA - dateB;
                // Provide stable sort fallback
                return 0;
            });
        }

        if (isEditMode && project) {
            updateProject.mutate({ id: project.id, data: data as any }, {
                onSuccess: () => {
                    toast({ title: "Success", description: "Project updated successfully." });
                    setOpen(false);
                },
                onError: (error) => {
                    toast({
                        title: "Error",
                        description: error.message,
                        variant: "destructive"
                    });
                }
            });
        } else {
            createProject.mutate(data as InsertProject, {
                onSuccess: () => {
                    toast({ title: "Success", description: "Project created successfully." });
                    setOpen(false);
                    form.reset();
                },
                onError: (error) => {
                    toast({
                        title: "Error",
                        description: error.message,
                        variant: "destructive"
                    });
                }
            });
        }
    };

    const handleLocationSelect = async (lat: number, lng: number) => {
        form.setValue("latitude", parseFloat(lat.toFixed(6)));
        form.setValue("longitude", parseFloat(lng.toFixed(6)));

        // Reverse Geocoding
        setIsResolvingAddress(true);
        try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
            if (res.ok) {
                const data = await res.json();
                if (data.display_name) {
                    form.setValue("address", data.display_name);
                }
            }
        } catch (error) {
            console.error("Failed to resolve address", error);
        } finally {
            setIsResolvingAddress(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setOpen}>
            {trigger && (
                <DialogTrigger asChild>
                    {trigger}
                </DialogTrigger>
            )}
            <DialogContent className="sm:max-w-[1000px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-2xl font-display">
                        {isEditMode ? "Edit Pekerjaan" : "Buat Pekerjaan Baru"}
                    </DialogTitle>
                </DialogHeader>

                {isLockedByDelay && (
                    <div className={`mt-4 px-4 py-3 rounded-lg flex items-start gap-3 ${bypassUnlocked
                        ? 'bg-amber-50 border border-amber-200 text-amber-700'
                        : 'bg-red-50 border border-red-200 text-red-700'
                    }`}>
                        {bypassUnlocked ? (
                            <ShieldCheck className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
                        ) : (
                            <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                        )}
                        <div className="text-sm flex-1">
                            {bypassUnlocked ? (
                                <>
                                    <p className="font-bold">🔓 Lock Dibuka — Mode Bypass Aktif</p>
                                    <p className="opacity-90 mt-1">Anda dapat mengedit status dan tanggal selesai project ini.</p>
                                </>
                            ) : (
                                <>
                                    <p className="font-bold">Pekerjaan Terkunci (Delay)</p>
                                    <p className="opacity-90 mt-1">Pekerjaan ini telah melewati masa kontrak dan belum berstatus "Done". Status telah dikunci ke "Delayed" dan Tanggal Selesai tidak dapat diubah. Silakan buat Addendum untuk memperpanjang waktu pelaksanaan, atau bypass lock di bawah.</p>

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

                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 mt-4">
                    {/* Category Selector */}
                    <div className="bg-muted/30 p-4 rounded-lg border">
                        <Label className="text-sm font-medium mb-3 block">Kategori Pekerjaan</Label>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => form.setValue("category", "kontraktual")}
                                className={`p-4 rounded-lg border-2 text-left transition-all ${isKontraktual
                                    ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                                    : 'border-border hover:border-muted-foreground/30'
                                    }`}
                            >
                                <div className="font-semibold text-sm">📋 Kontraktual</div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Pekerjaan dengan kontrak, jadwal, nilai kontrak, dan kurva S
                                </p>
                            </button>
                            <button
                                type="button"
                                onClick={() => form.setValue("category", "non-kontraktual")}
                                className={`p-4 rounded-lg border-2 text-left transition-all ${!isKontraktual
                                    ? 'border-purple-500 bg-purple-50 ring-2 ring-purple-200'
                                    : 'border-border hover:border-muted-foreground/30'
                                    }`}
                            >
                                <div className="font-semibold text-sm flex items-center gap-1"><FileX className="w-4 h-4" /> Non-Kontraktual</div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Pekerjaan sederhana: nama, jadwal, sub pekerjaan, dan lokasi
                                </p>
                            </button>
                        </div>
                    </div>

                    <div className={`grid gap-8 ${isKontraktual ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                        {/* Left Column: Form Fields */}
                        <div className="space-y-6">
                            <div className="space-y-4">
                                <h3 className="font-semibold text-lg border-b pb-2">Informasi Pekerjaan</h3>
                                <div className="space-y-2">
                                    <Label htmlFor="name">Nama Pekerjaan *</Label>
                                    <Input id="name" {...form.register("name")} placeholder="e.g. Pembangunan Dermaga" />
                                    {form.formState.errors.name && (
                                        <p className="text-sm text-red-500">{form.formState.errors.name.message}</p>
                                    )}
                                </div>

                                {/* Contract fields - only for kontraktual */}
                                {isKontraktual && (
                                    <>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label htmlFor="vendorName">Nama Penyedia *</Label>
                                                <Input id="vendorName" {...form.register("vendorName")} placeholder="PT Konstruksi Jaya" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="contractNumber">Nomor Kontrak *</Label>
                                                <Input id="contractNumber" {...form.register("contractNumber")} placeholder="KONTRAK/2024/001" />
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="contractValue">Nilai Kontrak (IDR) *</Label>
                                            <FormattedNumberInput
                                                id="contractValue"
                                                value={form.watch("contractValue") || ""}
                                                onChange={(val) => form.setValue("contractValue", Number(val))}
                                                placeholder="1.000.000.000"
                                            />
                                        </div>
                                    </>
                                )}

                                {/* Date fields - for both kontraktual and non-kontraktual */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="startDate">Tanggal Mulai *</Label>
                                        <Input id="startDate" type="date" {...form.register("startDate")} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="endDate">Tanggal Selesai *</Label>
                                        <Input id="endDate" type="date" min={form.watch("startDate") ? new Date(new Date(form.watch("startDate")!).getTime() + 86400000).toISOString().split('T')[0] : undefined} {...form.register("endDate")} disabled={effectiveLock} />
                                    </div>
                                </div>
                                {form.watch("startDate") && form.watch("endDate") && (
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className="text-xs text-muted-foreground">Durasi Pekerjaan:</span>
                                        <span className="text-sm font-bold bg-emerald-100 text-emerald-700 px-3 py-1 rounded-full border border-emerald-200">
                                            {Math.floor((new Date(form.watch("endDate")!).getTime() - new Date(form.watch("startDate")!).getTime()) / (1000 * 60 * 60 * 24)) + 1} Hari Kalender
                                        </span>
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <Label htmlFor="status">Status *</Label>
                                    <Select
                                        onValueChange={(val) => form.setValue("status", normalizeProjectStatus(val))}
                                        defaultValue={effectiveLock ? "Delayed" : normalizeProjectStatus(form.getValues("status"))}
                                        value={effectiveLock ? "Delayed" : normalizeProjectStatus(form.watch("status"))}
                                        disabled={effectiveLock}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Pilih status" />
                                        </SelectTrigger>
                                        <SelectContent className="bg-white z-50">
                                            <SelectItem value="Upcoming">Upcoming</SelectItem>
                                            <SelectItem value="Done">Done</SelectItem>
                                            <SelectItem value="Delayed">Delayed</SelectItem>
                                            <SelectItem value="In Progress">In Progress</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Sub Pekerjaan - for Non-Kontraktual, placed after Status */}
                            {!isKontraktual && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between border-b pb-2">
                                        <h3 className="font-semibold text-lg">Sub Pekerjaan *</h3>
                                        <div className="flex gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => append({ name: "", weight: 0 })}
                                                className="h-8 gap-1"
                                            >
                                                <Plus className="w-3 h-3" /> Tambah Item
                                            </Button>
                                        </div>
                                    </div>

                                    {fields.length === 0 ? (
                                        <div className="rounded-lg border border-dashed p-4 bg-muted/20 text-sm text-muted-foreground">
                                            Belum ada sub pekerjaan. Tambahkan minimal 1 item.
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {fields.map((field, index) => (
                                                <div key={field.id} className="flex items-center gap-2">
                                                    <Input
                                                        {...form.register(`workItems.${index}.name` as const)}
                                                        placeholder="Nama sub pekerjaan"
                                                    />
                                                    <div className="w-[88px] rounded-md border bg-muted/30 px-2 py-2 text-center text-xs font-semibold text-muted-foreground">
                                                        {(checklistWeightsPreview[index] || 0).toFixed(2)}%
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => remove(index)}
                                                        className="text-red-500 hover:text-red-700 hover:bg-red-50 h-9 w-9"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <p className="text-xs text-muted-foreground">
                                        * Progress dihitung otomatis dari jumlah sub pekerjaan selesai, dengan bobot dibagi proporsional.
                                    </p>
                                </div>
                            )}

                            <div className="space-y-4">
                                <h3 className="font-semibold text-lg border-b pb-2">Lokasi & Deskripsi</h3>
                                <div className="space-y-2">
                                    <Label>Lokasi {!isKontraktual && '*'} (Klik pada peta untuk memilih)</Label>
                                    <div className="h-[250px] w-full rounded-lg overflow-hidden border">
                                        <MapContainer center={[currentLatitude || -2.5, currentLongitude || 118.0] as any} zoom={5} className="h-full w-full">
                                            <TileLayer
                                                attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' as any}
                                                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                            />
                                            <LocationMarker
                                                onLocationSelect={handleLocationSelect}
                                                initialPosition={currentLatitude && currentLongitude ? [currentLatitude, currentLongitude] : undefined}
                                            />
                                        </MapContainer>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <Label htmlFor="latitude" className="text-xs">Latitude</Label>
                                            <Input id="latitude" type="number" step="any" {...form.register("latitude")} readOnly className="bg-muted h-8 text-xs" />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="longitude" className="text-xs">Longitude</Label>
                                            <Input id="longitude" type="number" step="any" {...form.register("longitude")} readOnly className="bg-muted h-8 text-xs" />
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <div className="flex justify-between items-center">
                                        <Label htmlFor="address" className="text-xs">Alamat Pekerjaan</Label>
                                        {isResolvingAddress && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                                    </div>
                                    <Textarea
                                        id="address"
                                        {...form.register("address")}
                                        placeholder="Alamat akan terisi otomatis saat pin dipilih..."
                                        className="h-[60px] text-xs resize-none"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="description">{isKontraktual ? 'Deskripsi' : 'Keterangan / Detail Pekerjaan'}</Label>
                                    <Textarea
                                        id="description"
                                        {...form.register("description")}
                                        placeholder={isKontraktual ? "Lingkup pekerjaan..." : "Detail pekerjaan yang akan dilakukan..."}
                                        className={isKontraktual ? "h-[80px]" : "h-[120px]"}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Right Column: Sub-Work Items - Only for Kontraktual */}
                        {isKontraktual && (
                            <div className="space-y-6">
                                <div className="flex items-center justify-between border-b pb-2">
                                    <h3 className="font-semibold text-lg">Sub-Pekerjaan (WBS)</h3>
                                    <div className="flex gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                const currentItems = form.getValues("workItems");
                                                if (currentItems && currentItems.length > 0) {
                                                    const sorted = [...currentItems].sort((a, b) => {
                                                        const dateA = new Date(a.startDate || "").getTime() || 0;
                                                        const dateB = new Date(b.startDate || "").getTime() || 0;
                                                        return dateA - dateB;
                                                    });
                                                    form.setValue("workItems", sorted);
                                                }
                                            }}
                                            className="h-8 gap-1"
                                        >
                                            Urutkan Tanggal
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => append({ name: "", weight: 0 })}
                                            className="h-8 gap-1"
                                        >
                                            <Plus className="w-3 h-3" /> Tambah
                                        </Button>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    {fields.length === 0 && (
                                        <p className="text-sm text-muted-foreground text-center py-8 border-2 border-dashed rounded-lg">
                                            Belum ada sub-pekerjaan didefinisikan.
                                        </p>
                                    )}

                                    <div className="space-y-3">
                                        {fields.map((field, index) => {
                                            // Logic for sequential dates
                                            const prevItem = index > 0 ? watchWorkItems[index - 1] : null;
                                            const minDate = (prevItem?.endDate || form.watch("startDate"))?.split('T')[0] || undefined;
                                            const maxDate = form.watch("endDate")?.split('T')[0] || undefined;

                                            return (
                                                <div key={field.id} className="p-3 border rounded-lg bg-card space-y-3">
                                                    <div className="flex gap-3 items-start">
                                                        <div className="flex-1 space-y-1">
                                                            <Label className="text-xs">Item Name</Label>
                                                            <Input
                                                                {...form.register(`workItems.${index}.name` as const)}
                                                                placeholder="Nama Sub-Pekerjaan"
                                                                className="h-8"
                                                            />
                                                        </div>
                                                        <div className="w-24 space-y-1">
                                                            <Label className="text-xs">Weight (%)</Label>
                                                            <div className="relative">
                                                                <Input
                                                                    type="number"
                                                                    {...form.register(`workItems.${index}.weight` as const)}
                                                                    placeholder="%"
                                                                    className="pr-6 h-8"
                                                                />
                                                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">%</span>
                                                            </div>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() => remove(index)}
                                                            className="text-red-500 hover:text-red-700 hover:bg-red-50 mt-6 h-8 w-8"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </Button>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div className="space-y-1">
                                                            <Label className="text-xs text-muted-foreground">Start Schedule</Label>
                                                            <Input
                                                                type="date"
                                                                min={
                                                                    prevItem?.endDate
                                                                        ? new Date(new Date(prevItem.endDate).getTime() + 86400000).toISOString().split('T')[0]
                                                                        : (form.watch("startDate") ? form.watch("startDate")!.split('T')[0] : undefined)
                                                                }
                                                                max={form.watch("endDate") ? form.watch("endDate")!.split('T')[0] : undefined}
                                                                {...form.register(`workItems.${index}.startDate` as const)}
                                                                className="h-8 text-xs"
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label className="text-xs text-muted-foreground flex justify-between">
                                                                End Schedule
                                                                {watchWorkItems[index]?.startDate && watchWorkItems[index]?.endDate && (
                                                                    <span className="text-[10px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-md border border-blue-200">
                                                                        Durasi: {Math.floor((new Date(watchWorkItems[index].endDate).getTime() - new Date(watchWorkItems[index].startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1} Hari
                                                                    </span>
                                                                )}
                                                            </Label>
                                                            <Input
                                                                type="date"
                                                                min={
                                                                    watchWorkItems[index]?.startDate
                                                                        ? new Date(new Date(watchWorkItems[index].startDate).getTime() + 86400000).toISOString().split('T')[0]
                                                                        : (form.watch("startDate") ? form.watch("startDate")!.split('T')[0] : undefined)
                                                                }
                                                                max={form.watch("endDate") ? form.watch("endDate")!.split('T')[0] : undefined}
                                                                {...form.register(`workItems.${index}.endDate` as const)}
                                                                className="h-8 text-xs"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {fields.length > 0 && (
                                        <div className={`p-3 rounded-lg flex justify-between items-center font-medium ${totalWeight === 100 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                                            <span>Total Bobot:</span>
                                            <span>{totalWeight}% {totalWeight === 100 ? '✓' : ''}</span>
                                        </div>
                                    )}

                                    {fields.length > 0 && totalWeight !== 100 && (
                                        <p className="text-xs text-red-500 italic">
                                            * Total bobot harus 100% untuk melanjutkan.
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                    </div>

                    <div className="flex justify-end gap-3 pt-4 border-t sticky bottom-0 bg-white">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                        <Button
                            type="submit"
                            disabled={createProject.isPending || updateProject.isPending || (isKontraktual && fields.length > 0 && totalWeight !== 100)}
                        >
                            {(createProject.isPending || updateProject.isPending) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            {isEditMode ? "Simpan Perubahan" : "Buat Proyek"}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog >
    );
}
