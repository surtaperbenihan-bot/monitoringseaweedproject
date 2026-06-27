import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Link } from "wouter";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  DollarSign,
  FileX,
  Filter,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { type Project } from "@shared/schema";
import { useProjectProgress, useProjects, useLocations } from "@/hooks/use-projects";
import { computeEWSStatus, getEWSBadgeInfo, getDeviationValue, type EWSStatus } from "@/lib/ews";
import MapComponent from "@/components/MapComponent";
import Navigation from "@/components/Navigation";
import ProjectDialog from "@/components/ProjectDialog";
import DashboardGantt from "@/components/DashboardGantt";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

type CategoryFilter = "all" | "kontraktual" | "non-kontraktual";
type FilterFieldKey =
  | "projectName"
  | "status"
  | "vendorName"
  | "contractNumber"
  | "startDate"
  | "endDate"
  | "projectTheme";

type FilterLogic = "AND" | "OR";
type ConditionOperator = "equals" | "contains" | "is_empty" | "on_or_after" | "on_or_before" | "between";
type FieldType = "text" | "enum" | "date";

type FilterCondition = {
  id: string;
  field: FilterFieldKey;
  operator: ConditionOperator;
  value: string;
  valueTo: string;
};

const FILTER_FIELD_LABEL: Record<FilterFieldKey, string> = {
  projectName: "Nama Proyek",
  status: "Status",
  vendorName: "Vendor",
  contractNumber: "No. Kontrak",
  startDate: "Tanggal Mulai",
  endDate: "Tanggal Berakhir",
  projectTheme: "Tema Proyek",
};

const FILTER_FIELDS_BY_CATEGORY: Record<CategoryFilter, FilterFieldKey[]> = {
  all: ["projectName", "status", "vendorName", "contractNumber", "startDate", "endDate", "projectTheme"],
  kontraktual: ["projectName", "status", "vendorName", "contractNumber", "startDate", "endDate", "projectTheme"],
  "non-kontraktual": ["projectName", "status", "startDate", "endDate", "projectTheme"],
};

const OPERATOR_LABEL: Record<ConditionOperator, string> = {
  equals: "=",
  contains: "berisi",
  is_empty: "kosong",
  on_or_after: ">=",
  on_or_before: "<=",
  between: "antara",
};

const FIELD_CONFIG: Record<
  FilterFieldKey,
  {
    type: FieldType;
    operators: ConditionOperator[];
    options?: string[];
  }
> = {
  projectName: {
    type: "text",
    operators: ["contains", "equals", "is_empty"],
  },
  status: {
    type: "enum",
    operators: ["equals", "is_empty"],
    options: ["Upcoming", "In Progress", "Done", "Delayed", "Postponed", "Completed"],
  },
  vendorName: {
    type: "text",
    operators: ["contains", "equals", "is_empty"],
  },
  contractNumber: {
    type: "text",
    operators: ["contains", "equals", "is_empty"],
  },
  startDate: {
    type: "date",
    operators: ["equals", "on_or_after", "on_or_before", "between", "is_empty"],
  },
  endDate: {
    type: "date",
    operators: ["equals", "on_or_after", "on_or_before", "between", "is_empty"],
  },
  projectTheme: {
    type: "enum",
    operators: ["equals", "is_empty"],
    // Options will be dynamically populated from projects
  },
};

function normalizeCategory(project: Pick<Project, "category">): Exclude<CategoryFilter, "all"> {
  return project.category === "non-kontraktual" ? "non-kontraktual" : "kontraktual";
}

function categoryLabel(value: CategoryFilter): string {
  if (value === "kontraktual") return "Kontraktual";
  if (value === "non-kontraktual") return "Non-Kontraktual";
  return "Semua Kategori";
}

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

function isInProgressStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "in progress";
}

function isUpcomingStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "upcoming";
}

function isPostponedStatus(status?: string | null): boolean {
  return normalizeStatus(status) === "postponed";
}

function getStatusBadgeClass(status?: string | null): string {
  if (isDoneStatus(status)) return "bg-green-100 text-green-700";
  if (isDelayedStatus(status)) return "animate-delayed-blink bg-red-100 text-red-700";
  if (isUpcomingStatus(status)) return "bg-slate-100 text-slate-700";
  if (isPostponedStatus(status)) return "bg-yellow-100 text-yellow-700";
  return "bg-blue-100 text-blue-700";
}

function getProjectFieldValue(project: Project, field: FilterFieldKey): string {
  if (field === "projectName") return project.name?.trim() || "";
  if (field === "status") return project.status?.trim() || "";
  if (field === "vendorName") return project.vendorName?.trim() || "";
  if (field === "contractNumber") return project.contractNumber?.trim() || "";
  if (field === "startDate") return project.startDate?.trim() || "";
  if (field === "projectTheme") return project.projectTheme?.trim() || "";
  return project.endDate?.trim() || "";
}

function formatFilterValueLabel(field: FilterFieldKey, value: string): string {
  if (!value.trim()) return "kosong";
  if ((field === "startDate" || field === "endDate") && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return format(new Date(value), "dd MMM yyyy");
  }
  return value;
}

function defaultOperator(field: FilterFieldKey): ConditionOperator {
  return FIELD_CONFIG[field].operators[0];
}

function makeCondition(field: FilterFieldKey): FilterCondition {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    field,
    operator: defaultOperator(field),
    value: "",
    valueTo: "",
  };
}

function isConditionReady(condition: FilterCondition): boolean {
  if (condition.operator === "is_empty") return true;
  if (condition.operator === "between") {
    return condition.value.trim().length > 0 && condition.valueTo.trim().length > 0;
  }
  return condition.value.trim().length > 0;
}

function evaluateCondition(project: Project, condition: FilterCondition): boolean {
  const fieldValue = getProjectFieldValue(project, condition.field);
  const normalizedFieldValue = fieldValue.toLowerCase();
  const normalizedInput = condition.value.trim().toLowerCase();
  const isEmptyField = fieldValue.trim().length === 0;

  if (condition.operator === "is_empty") return isEmptyField;

  if (condition.operator === "contains") {
    return !isEmptyField && normalizedFieldValue.includes(normalizedInput);
  }

  if (condition.operator === "equals") {
    return normalizedFieldValue === normalizedInput;
  }

  if (condition.operator === "on_or_after") {
    return fieldValue >= condition.value;
  }

  if (condition.operator === "on_or_before") {
    return fieldValue <= condition.value;
  }

  return fieldValue >= condition.value && fieldValue <= condition.valueTo;
}

function conditionSummary(condition: FilterCondition): string {
  const fieldLabel = FILTER_FIELD_LABEL[condition.field];
  if (condition.operator === "is_empty") {
    return `${fieldLabel} ${OPERATOR_LABEL[condition.operator]}`;
  }
  if (condition.operator === "between") {
    return `${fieldLabel} ${OPERATOR_LABEL[condition.operator]} ${formatFilterValueLabel(
      condition.field,
      condition.value,
    )} - ${formatFilterValueLabel(condition.field, condition.valueTo)}`;
  }
  return `${fieldLabel} ${OPERATOR_LABEL[condition.operator]} ${formatFilterValueLabel(
    condition.field,
    condition.value,
  )}`;
}

function EWSSummaryBadges({ projects }: { projects: Project[] }) {
  const [statuses, setStatuses] = useState<Record<number, EWSStatus>>({});

  const reportStatus = useCallback((id: number, status: EWSStatus) => {
    setStatuses(prev => {
      if (prev[id] === status) return prev;
      return { ...prev, [id]: status };
    });
  }, []);

  const projectIds = new Set(projects.map(p => p.id));
  const activeStatuses = Object.entries(statuses)
    .filter(([id]) => projectIds.has(Number(id)))
    .map(([, s]) => s);

  const kontrakHabisCount = activeStatuses.filter(s => s === 'kontrak_habis').length;
  const kritisCount = activeStatuses.filter(s => s === 'kritis').length;
  const kontrakSegeraCount = activeStatuses.filter(s => s === 'kontrak_segera').length;
  const waspadaCount = activeStatuses.filter(s => s === 'waspada').length;
  const overdueCount = activeStatuses.filter(s => s === 'overdue').length;

  return (
    <>
      {projects.map(p => (
        <EWSReporter key={p.id} project={p} onStatus={reportStatus} />
      ))}
      {kontrakHabisCount > 0 && (
        <span className="rounded-full bg-red-200 px-2 py-1 text-xs font-medium text-red-900 animate-critical-blink">
          {kontrakHabisCount} Kontrak Habis
        </span>
      )}
      {kritisCount > 0 && (
        <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-700 animate-critical-blink">
          {kritisCount} Kritis
        </span>
      )}
      {kontrakSegeraCount > 0 && (
        <span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-medium text-orange-800">
          {kontrakSegeraCount} Kontrak Segera Habis
        </span>
      )}
      {waspadaCount > 0 && (
        <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700">
          {waspadaCount} Waspada
        </span>
      )}
      {overdueCount > 0 && (
        <span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-medium text-orange-700 animate-overdue-blink">
          {overdueCount} Overdue
        </span>
      )}
    </>
  );
}

function EWSReporter({ project, onStatus }: { project: Project; onStatus: (id: number, status: EWSStatus) => void }) {
  const { data: progress } = useProjectProgress(project.id);
  const latestProgress =
    progress && progress.length > 0
      ? [...progress].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
      : null;

  const ewsStatus = progress !== undefined ? computeEWSStatus(project, latestProgress) : null;

  useEffect(() => {
    onStatus(project.id, ewsStatus);
  }, [project.id, ewsStatus, onStatus]);

  return null;
}

function RunningText({ projects }: { projects: Project[] }) {
  if (projects.length === 0) return null;

  // Make running text speed constant based on number of items (approx 3.5s per item, min 25s)
  const duration = Math.max(25, projects.length * 3.5);

  return (
    <div className="mb-8 w-full overflow-hidden rounded-lg border border-primary/20 bg-gradient-to-r from-primary/10 via-primary/5 to-primary/10 py-2">
      <div 
        className="animate-marquee flex items-center gap-8 whitespace-nowrap"
        style={{ animationDuration: `${duration}s` }}
      >
        {projects.map((project) => (
          <ProjectProgressItem key={project.id} project={project} />
        ))}
        {projects.map((project) => (
          <ProjectProgressItem key={`dup-${project.id}`} project={project} />
        ))}
      </div>
    </div>
  );
}

function ProjectProgressItem({ project }: { project: Project }) {
  const isDelayed = isDelayedStatus(project.status);
  const isKontraktual = normalizeCategory(project) === "kontraktual";
  const { data: progress } = useProjectProgress(project.id);
  const latestProgress =
    progress && progress.length > 0
      ? progress.reduce((latest, current) =>
        new Date(current.date).getTime() > new Date(latest.date).getTime() ? current : latest,
      )
      : null;

  const ewsStatus = progress !== undefined ? computeEWSStatus(project, latestProgress) : null;
  const ewsBadge = getEWSBadgeInfo(ewsStatus);

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-4 py-1 text-sm font-medium ${
        ewsStatus === 'kontrak_habis'
          ? "bg-red-100 text-red-800 ring-1 ring-red-300"
          : ewsStatus === 'kritis'
            ? "bg-red-50 text-red-700 ring-1 ring-red-200"
            : ewsStatus === 'kontrak_segera'
              ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
              : ewsStatus === 'overdue'
                ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                : isDelayed
                  ? "bg-red-100 text-red-700"
                  : isKontraktual
                    ? "bg-white/80 text-gray-700"
                    : "bg-purple-100 text-purple-700"
      }`}
    >
      {(isDelayed || ewsStatus === 'kritis' || ewsStatus === 'overdue' || ewsStatus === 'kontrak_habis') && <AlertTriangle className="h-3 w-3" />}
      <span className="font-semibold">{project.name}:</span>
      {isKontraktual ? (
        <span className={`font-medium ${
          ewsStatus === 'kontrak_habis' ? "text-red-700"
          : ewsStatus === 'kritis' ? "text-red-600"
          : ewsStatus === 'kontrak_segera' ? "text-orange-600"
          : ewsStatus === 'waspada' ? "text-amber-600"
          : isDelayed ? "text-red-600" : "text-primary"
        }`}>
          {latestProgress?.actualProgress?.toFixed(1) ?? "0.0"}%
        </span>
      ) : (
        <span className={`font-medium flex items-center gap-2 ${ewsStatus === 'overdue' ? "text-orange-600" : isDelayed ? "text-red-600" : "text-purple-700"}`}>
          <span>{latestProgress?.actualProgress?.toFixed(1) ?? "0.0"}%</span>
          <span className="opacity-70 text-xs text-purple-900/60 uppercase tracking-wider">({project.status})</span>
        </span>
      )}
      {ewsBadge && (
        <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${ewsBadge.className}`}>
          {ewsBadge.label}
        </span>
      )}
    </span>
  );
}

export default function Home() {
  const { data: projects = [], isLoading, error } = useProjects();
  const { data: allLocations } = useLocations();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>(() => {
    const saved = sessionStorage.getItem("homeState_categoryFilter");
    return (saved as CategoryFilter) || "all";
  });
  const [logicOperator, setLogicOperator] = useState<FilterLogic>(() => {
    const saved = sessionStorage.getItem("homeState_logicOperator");
    return (saved as FilterLogic) || "AND";
  });
  const [conditions, setConditions] = useState<FilterCondition[]>(() => {
    const saved = sessionStorage.getItem("homeState_conditions");
    try { return saved ? JSON.parse(saved) : []; } catch { return []; }
  });
  const [isFilterExpanded, setIsFilterExpanded] = useState(() => {
    const saved = sessionStorage.getItem("homeState_isFilterExpanded");
    return saved === "true";
  });
  const [selectedThemes, setSelectedThemes] = useState<Set<string>>(() => {
    const saved = sessionStorage.getItem("homeState_selectedThemes");
    try { return saved ? new Set<string>(JSON.parse(saved)) : new Set<string>(); } catch { return new Set<string>(); }
  });
  const [isThemeDropdownOpen, setIsThemeDropdownOpen] = useState(false);
  const [selectedLocations, setSelectedLocations] = useState<Set<number>>(() => {
    const saved = sessionStorage.getItem("homeState_selectedLocations");
    try { return saved ? new Set<number>(JSON.parse(saved)) : new Set<number>(); } catch { return new Set<number>(); }
  });
  const [isLocationDropdownOpen, setIsLocationDropdownOpen] = useState(false);

  useEffect(() => {
    sessionStorage.setItem("homeState_categoryFilter", categoryFilter);
    sessionStorage.setItem("homeState_logicOperator", logicOperator);
    sessionStorage.setItem("homeState_conditions", JSON.stringify(conditions));
    sessionStorage.setItem("homeState_isFilterExpanded", String(isFilterExpanded));
    sessionStorage.setItem("homeState_selectedThemes", JSON.stringify(Array.from(selectedThemes)));
    sessionStorage.setItem("homeState_selectedLocations", JSON.stringify(Array.from(selectedLocations)));
  }, [categoryFilter, logicOperator, conditions, isFilterExpanded, selectedThemes, selectedLocations]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<number>>(new Set());
  const [projectSearchQuery, setProjectSearchQuery] = useState("");
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = useState(false);

  const kontraktualProjects = useMemo(
    () => projects.filter((project) => normalizeCategory(project) === "kontraktual"),
    [projects],
  );
  const nonKontraktualProjects = useMemo(
    () => projects.filter((project) => normalizeCategory(project) === "non-kontraktual"),
    [projects],
  );

  const projectsAfterCategory = useMemo(
    () =>
      projects.filter((project) =>
        categoryFilter === "all" ? true : normalizeCategory(project) === categoryFilter,
      ),
    [projects, categoryFilter],
  );

  const availableFieldOptions = useMemo(
    () => FILTER_FIELDS_BY_CATEGORY[categoryFilter],
    [categoryFilter],
  );

  useEffect(() => {
    setConditions((prev) =>
      prev
        .filter((condition) => availableFieldOptions.includes(condition.field))
        .map((condition) => {
          const allowedOperators = FIELD_CONFIG[condition.field].operators;
          if (allowedOperators.includes(condition.operator)) return condition;
          return {
            ...condition,
            operator: defaultOperator(condition.field),
            value: "",
            valueTo: "",
          };
        }),
    );
  }, [availableFieldOptions]);

  // Listen for voice-filter commands from VoiceAssistant
  useEffect(() => {
    const handleVoiceFilter = (e: Event) => {
      const customEvent = e as CustomEvent;
      const payload = customEvent.detail;
      
      if (!payload) return;

      // Apply category filter
      if (payload.category === "kontraktual" || payload.category === "non-kontraktual" || payload.category === "all") {
        setCategoryFilter(payload.category);
      }

      // Apply search keyword
      if (typeof payload.search === "string") {
        setProjectSearchQuery(payload.search);
        // Automatically open the dropdown if there's a search term, unless it's empty
        if (payload.search.trim()) {
          setIsProjectDropdownOpen(true);
        } else {
          setIsProjectDropdownOpen(false);
        }
      }

      // Apply status filter via Advanced conditions if status is provided
      if (typeof payload.status === "string") {
        if (payload.status) {
          // Clear existing conditions and add the new status condition
          setConditions([
            {
              id: `voice-${Date.now()}`,
              field: "status",
              operator: "equals",
              value: payload.status,
              valueTo: "",
            }
          ]);
          setIsFilterExpanded(true);
        } else {
          // If status is specifically an empty string, we should clear conditions to simulate "reset"
          setConditions([]);
          setIsFilterExpanded(false);
        }
      }
    };

    window.addEventListener("voice-filter", handleVoiceFilter);
    return () => window.removeEventListener("voice-filter", handleVoiceFilter);
  }, []);

  const readyConditions = useMemo(
    () => conditions.filter((condition) => isConditionReady(condition)),
    [conditions],
  );

  const filteredProjects = useMemo(() => {
    let result = projectsAfterCategory;

    // Apply project selection filter
    if (selectedProjectIds.size > 0) {
      result = result.filter((project) => selectedProjectIds.has(project.id));
    }

    // Apply condition filters
    if (readyConditions.length > 0) {
      result = result.filter((project) => {
        const results = readyConditions.map((condition) => evaluateCondition(project, condition));
        return logicOperator === "AND" ? results.every(Boolean) : results.some(Boolean);
      });
    }

    // Apply theme selection filter
    if (selectedThemes.size > 0) {
      result = result.filter((project) => project.projectTheme && selectedThemes.has(project.projectTheme.trim()));
    }

    // Apply location selection filter
    if (selectedLocations.size > 0) {
      result = result.filter((project) => project.locationId && selectedLocations.has(project.locationId));
    }

    return result;
  }, [projectsAfterCategory, readyConditions, logicOperator, selectedProjectIds, selectedThemes, selectedLocations]);

  const hasActiveFilters = categoryFilter !== "all" || conditions.length > 0 || selectedProjectIds.size > 0 || selectedThemes.size > 0 || selectedLocations.size > 0;

  const availableThemes = useMemo(() => {
    const themes = new Set<string>();
    projects.forEach(p => {
      if (p.projectTheme && p.projectTheme.trim()) {
        themes.add(p.projectTheme.trim());
      }
    });
    return Array.from(themes).sort();
  }, [projects]);

  // Projects available for the multi-select dropdown (respects category filter)
  const projectsForSelector = useMemo(() => {
    const query = projectSearchQuery.trim().toLowerCase();
    if (!query) return projectsAfterCategory;
    return projectsAfterCategory.filter((p) => p.name.toLowerCase().includes(query));
  }, [projectsAfterCategory, projectSearchQuery]);

  const toggleProjectSelection = (id: number) => {
    setSelectedProjectIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const totalValue = kontraktualProjects.reduce((sum, project) => sum + (project.contractValue || 0), 0);
  const delayedCount = projects.filter((project) => isDelayedStatus(project.status)).length;
  const activeProjects = projects.filter((project) => isInProgressStatus(project.status)).length;
  const doneCount = projects.filter((project) => isDoneStatus(project.status)).length;
  const upcomingCount = projects.filter((project) => isUpcomingStatus(project.status)).length;
  const postponedCount = projects.filter((project) => isPostponedStatus(project.status)).length;

  const addCondition = () => {
    if (availableFieldOptions.length === 0) return;
    setConditions((prev) => [...prev, makeCondition(availableFieldOptions[0])]);
  };

  const updateCondition = (id: string, updater: (condition: FilterCondition) => FilterCondition) => {
    setConditions((prev) => prev.map((condition) => (condition.id === id ? updater(condition) : condition)));
  };

  const removeCondition = (id: string) => {
    setConditions((prev) => prev.filter((condition) => condition.id !== id));
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center text-red-500">
        Error loading projects: {error.message}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 pb-20">
      <Navigation />

      <main className="w-full py-6">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
          <div className="mb-4 flex justify-end">
          <ProjectDialog
            trigger={
              <button className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-primary/90 hover:shadow-lg">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14" />
                  <path d="M12 5v14" />
                </svg>
                New Project
              </button>
            }
          />
        </div>

        <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Projects</CardTitle>
              <MapPin className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{projects.length}</div>
              <p className="text-xs text-muted-foreground">{activeProjects} active now</p>
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Contract Value</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {new Intl.NumberFormat("id-ID", {
                  style: "currency",
                  currency: "IDR",
                  maximumSignificantDigits: 3,
                }).format(totalValue)}
              </div>
              <p className="text-xs text-muted-foreground">Across all sites</p>
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Status Overview</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="mt-1 flex flex-wrap gap-2">
                <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700">
                  {activeProjects} In Progress
                </span>
                <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-700">
                  {doneCount} Done
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                  {upcomingCount} Upcoming
                </span>
                <span className={`rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-700${delayedCount > 0 ? " animate-delayed-blink" : ""}`}>
                  {delayedCount} Delayed
                </span>
                <span className="rounded-full bg-yellow-100 px-2 py-1 text-xs font-medium text-yellow-700">
                  {postponedCount} Postponed
                </span>
                <EWSSummaryBadges projects={projects} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Compact Filter Bar — always visible */}
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border/60 bg-white/90 px-4 py-2.5 shadow-sm">
          {/* Category selector chips */}
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            {(["all", "kontraktual", "non-kontraktual"] as CategoryFilter[]).map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setCategoryFilter(cat);
                  setSelectedProjectIds(new Set());
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${categoryFilter === cat
                  ? cat === "non-kontraktual"
                    ? "bg-purple-100 text-purple-700 ring-1 ring-purple-300"
                    : "bg-primary/10 text-primary ring-1 ring-primary/30"
                  : "bg-muted/50 text-muted-foreground hover:bg-muted"
                  }`}
              >
                {cat === "all" ? `Semua (${projects.length})` : cat === "kontraktual" ? `Kontraktual (${kontraktualProjects.length})` : `Non-K (${nonKontraktualProjects.length})`}
              </button>
            ))}
          </div>

          {/* Theme Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsThemeDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                selectedThemes.size > 0
                  ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                  : "bg-muted/50 text-muted-foreground hover:bg-muted"
              }`}
            >
              Tema Proyek
              {selectedThemes.size > 0 && (
                <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-white">
                  {selectedThemes.size}
                </span>
              )}
              <ChevronDown className="h-3 w-3" />
            </button>

            {isThemeDropdownOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setIsThemeDropdownOpen(false)} />
                <div className="absolute top-full left-0 z-40 mt-1 w-48 max-h-[240px] overflow-y-auto rounded-lg border border-border/60 bg-white shadow-lg py-1">
                  {availableThemes.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-center text-muted-foreground">Tidak ada tema.</div>
                  ) : (
                    availableThemes.map((theme) => {
                      const isSelected = selectedThemes.has(theme);
                      return (
                        <button
                          key={theme}
                          onClick={() => {
                            setSelectedThemes((prev) => {
                              const next = new Set(prev);
                              if (next.has(theme)) next.delete(theme);
                              else next.add(theme);
                              return next;
                            });
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/50 ${
                            isSelected ? "bg-primary/5" : ""
                          }`}
                        >
                          <div className={`h-3.5 w-3.5 rounded border flex items-center justify-center flex-shrink-0 ${
                            isSelected ? "bg-primary border-primary" : "border-border"
                          }`}>
                            {isSelected && (
                              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M2 6l3 3 5-5" />
                              </svg>
                            )}
                          </div>
                          <span className="font-medium truncate">{theme}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>

          {/* Location Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsLocationDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                selectedLocations.size > 0
                  ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                  : "bg-muted/50 text-muted-foreground hover:bg-muted"
              }`}
            >
              Lokasi
              {selectedLocations.size > 0 && (
                <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-white">
                  {selectedLocations.size}
                </span>
              )}
              <ChevronDown className="h-3 w-3" />
            </button>

            {isLocationDropdownOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setIsLocationDropdownOpen(false)} />
                <div className="absolute top-full left-0 z-40 mt-1 w-48 max-h-[240px] overflow-y-auto rounded-lg border border-border/60 bg-white shadow-lg py-1">
                  {(!allLocations || allLocations.length === 0) ? (
                    <div className="px-3 py-2 text-xs text-center text-muted-foreground">Tidak ada lokasi.</div>
                  ) : (
                    allLocations.map((loc) => {
                      const isSelected = selectedLocations.has(loc.id);
                      return (
                        <button
                          key={loc.id}
                          onClick={() => {
                            setSelectedLocations((prev) => {
                              const next = new Set(prev);
                              if (next.has(loc.id)) next.delete(loc.id);
                              else next.add(loc.id);
                              return next;
                            });
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/50 ${
                            isSelected ? "bg-primary/5" : ""
                          }`}
                        >
                          <div className={`h-3.5 w-3.5 rounded border flex items-center justify-center flex-shrink-0 ${
                            isSelected ? "bg-primary border-primary" : "border-border"
                          }`}>
                            {isSelected && (
                              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M2 6l3 3 5-5" />
                              </svg>
                            )}
                          </div>
                          <span className="font-medium truncate">{loc.name}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>

          {/* Divider */}
          <div className="hidden h-6 w-px bg-border/60 sm:block" />

          {/* Project multi-select */}
          <div className="relative flex-1 min-w-[200px] max-w-[400px]">
            <div
              className="flex items-center gap-2 rounded-lg border border-border/60 bg-white px-3 py-1.5 cursor-text"
              onClick={() => setIsProjectDropdownOpen(true)}
            >
              <Search className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
              {selectedProjectIds.size === 0 ? (
                <input
                  type="text"
                  value={projectSearchQuery}
                  onChange={(e) => { setProjectSearchQuery(e.target.value); setIsProjectDropdownOpen(true); }}
                  onFocus={() => setIsProjectDropdownOpen(true)}
                  placeholder="Cari & pilih proyek..."
                  className="flex-1 text-xs bg-transparent outline-none placeholder:text-muted-foreground/60"
                />
              ) : (
                <div className="flex flex-1 flex-wrap items-center gap-1">
                  {Array.from(selectedProjectIds).slice(0, 3).map((pid) => {
                    const p = projects.find((pr) => pr.id === pid);
                    if (!p) return null;
                    return (
                      <span key={pid} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                        {p.name.length > 15 ? p.name.slice(0, 15) + "…" : p.name}
                        <button onClick={(e) => { e.stopPropagation(); toggleProjectSelection(pid); }} className="hover:text-red-500">
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    );
                  })}
                  {selectedProjectIds.size > 3 && (
                    <span className="text-[10px] text-muted-foreground">+{selectedProjectIds.size - 3} lainnya</span>
                  )}
                  <input
                    type="text"
                    value={projectSearchQuery}
                    onChange={(e) => { setProjectSearchQuery(e.target.value); setIsProjectDropdownOpen(true); }}
                    onFocus={() => setIsProjectDropdownOpen(true)}
                    placeholder="Cari..."
                    className="flex-1 min-w-[60px] text-xs bg-transparent outline-none placeholder:text-muted-foreground/60"
                  />
                </div>
              )}
              {selectedProjectIds.size > 0 && (
                <button
                  onClick={(e) => { e.stopPropagation(); setSelectedProjectIds(new Set()); setProjectSearchQuery(""); }}
                  className="text-muted-foreground hover:text-red-500 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Dropdown */}
            {isProjectDropdownOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => { setIsProjectDropdownOpen(false); setProjectSearchQuery(""); }} />
                <div className="absolute top-full left-0 right-0 z-40 mt-1 max-h-[240px] overflow-y-auto rounded-lg border border-border/60 bg-white shadow-lg">
                  {projectsForSelector.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-center text-muted-foreground">Tidak ada proyek ditemukan.</div>
                  ) : (
                    projectsForSelector.map((p) => {
                      const isSelected = selectedProjectIds.has(p.id);
                      const isK = normalizeCategory(p) === "kontraktual";
                      return (
                        <button
                          key={p.id}
                          onClick={() => toggleProjectSelection(p.id)}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/50 ${isSelected ? "bg-primary/5" : ""
                            }`}
                        >
                          <div className={`h-3.5 w-3.5 rounded border flex items-center justify-center flex-shrink-0 ${isSelected ? "bg-primary border-primary" : "border-border"
                            }`}>
                            {isSelected && (
                              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M2 6l3 3 5-5" />
                              </svg>
                            )}
                          </div>
                          <span className={`px-1 py-0 rounded text-[8px] font-bold uppercase tracking-wider flex-shrink-0 ${isK ? "bg-primary/10 text-primary" : "bg-purple-100 text-purple-600"
                            }`}>
                            {isK ? "K" : "NK"}
                          </span>
                          <span className="font-medium truncate">{p.name}</span>
                          <span className={`ml-auto px-1.5 py-0 rounded text-[9px] font-bold ${getStatusBadgeClass(p.status)}`}>
                            {p.status}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>

          {/* Advanced Filter toggle + Active filter summary & reset */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsFilterExpanded((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${isFilterExpanded
                ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                : readyConditions.length > 0
                  ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
                  : "bg-muted/50 text-muted-foreground hover:bg-muted"
                }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              Advanced Filter
              {readyConditions.length > 0 && (
                <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[9px] font-bold text-white">
                  {readyConditions.length}
                </span>
              )}
            </button>

            {hasActiveFilters && (
              <button
                onClick={() => {
                  setCategoryFilter("all");
                  setSelectedProjectIds(new Set());
                  setProjectSearchQuery("");
                  setLogicOperator("AND");
                  setConditions([]);
                  setSelectedThemes(new Set());
                  setSelectedLocations(new Set());
                }}
                className="flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[10px] font-semibold text-red-600 hover:bg-red-100 transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Advanced Filter Collapsible Panel */}
        <div
          className={`overflow-hidden transition-all duration-300 ease-in-out ${isFilterExpanded ? "max-h-[600px] opacity-100" : "max-h-0 opacity-0"
            }`}
        >
          <div className="rounded-xl border border-border/60 bg-white/90 px-4 py-3 shadow-sm mt-2">
            {/* Logic toggle as segmented control */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Logika:</span>
                <div className="flex bg-muted/50 p-0.5 rounded-lg">
                  {(["AND", "OR"] as FilterLogic[]).map((logic) => (
                    <button
                      key={logic}
                      onClick={() => setLogicOperator(logic)}
                      className={`text-[11px] px-3 py-1 rounded-md transition-all font-medium ${logicOperator === logic
                        ? "bg-white shadow-sm text-primary"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      {logic === "AND" ? "Semua (AND)" : "Salah satu (OR)"}
                    </button>
                  ))}
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={addCondition} className="bg-white text-xs h-7">
                <Plus className="mr-1 h-3.5 w-3.5" />
                Tambah Kondisi
              </Button>
            </div>

            {/* Condition rows */}
            {conditions.length === 0 ? (
              <div className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-3 text-center text-xs text-muted-foreground">
                Tambah kondisi untuk filter lebih spesifik
              </div>
            ) : (
              <div className="space-y-2">
                {conditions.map((condition, index) => {
                  const config = FIELD_CONFIG[condition.field];
                  const showValueInput = condition.operator !== "is_empty";
                  const showSecondValue = condition.operator === "between";

                  return (
                    <div
                      key={condition.id}
                      className="flex items-center gap-2 rounded-md border border-border/60 bg-white p-2 shadow-sm"
                    >
                      <span className="text-[10px] font-semibold text-muted-foreground w-5 text-center flex-shrink-0">
                        {index + 1}
                      </span>

                      <Select
                        value={condition.field}
                        onValueChange={(value) =>
                          updateCondition(condition.id, (current) => ({
                            ...current,
                            field: value as FilterFieldKey,
                            operator: defaultOperator(value as FilterFieldKey),
                            value: "",
                            valueTo: "",
                          }))
                        }
                      >
                        <SelectTrigger className="bg-white h-8 text-xs min-w-[120px]">
                          <SelectValue placeholder="Field" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                          {availableFieldOptions.map((field) => (
                            <SelectItem key={field} value={field}>
                              {FILTER_FIELD_LABEL[field]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={condition.operator}
                        onValueChange={(value) =>
                          updateCondition(condition.id, (current) => {
                            const nextOperator = value as ConditionOperator;
                            if (nextOperator === "is_empty") {
                              return { ...current, operator: nextOperator, value: "", valueTo: "" };
                            }
                            if (nextOperator !== "between") {
                              return { ...current, operator: nextOperator, valueTo: "" };
                            }
                            return { ...current, operator: nextOperator };
                          })
                        }
                      >
                        <SelectTrigger className="bg-white h-8 text-xs w-[100px]">
                          <SelectValue placeholder="Op" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                          {config.operators.map((operator) => (
                            <SelectItem key={operator} value={operator}>
                              {OPERATOR_LABEL[operator]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {showValueInput ? (
                        config.type === "enum" ? (
                          <Select
                            value={condition.value}
                            onValueChange={(value) =>
                              updateCondition(condition.id, (current) => ({ ...current, value }))
                            }
                          >
                            <SelectTrigger className="bg-white h-8 text-xs flex-1 min-w-[100px]">
                              <SelectValue placeholder="Nilai" />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                              {(condition.field === "projectTheme"
                                ? Array.from(new Set(projects.map((p) => p.projectTheme).filter(Boolean))) as string[]
                                : config.options || []
                              ).map((option) => (
                                <SelectItem key={option} value={option}>
                                  {option}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            type={config.type === "date" ? "date" : "text"}
                            value={condition.value}
                            onChange={(event) =>
                              updateCondition(condition.id, (current) => ({
                                ...current,
                                value: event.target.value,
                              }))
                            }
                            placeholder="Nilai"
                            className="bg-white h-8 text-xs flex-1 min-w-[100px]"
                          />
                        )
                      ) : (
                        <div className="flex items-center rounded-md border border-input bg-muted/20 px-2 text-[10px] text-muted-foreground h-8 flex-1">
                          Tidak perlu nilai
                        </div>
                      )}

                      {showSecondValue && (
                        <Input
                          type="date"
                          value={condition.valueTo}
                          onChange={(event) =>
                            updateCondition(condition.id, (current) => ({
                              ...current,
                              valueTo: event.target.value,
                            }))
                          }
                          placeholder="Sampai"
                          className="bg-white h-8 text-xs w-[140px]"
                        />
                      )}

                      <button
                        onClick={() => removeCondition(condition.id)}
                        className="flex-shrink-0 h-7 w-7 flex items-center justify-center rounded-md text-red-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Active conditions summary pills */}
            {readyConditions.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                  Menampilkan {filteredProjects.length} proyek
                </span>
                {categoryFilter !== "all" && (
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">
                    Kategori: {categoryLabel(categoryFilter)}
                  </span>
                )}
                <span className="rounded-full bg-blue-100 px-2.5 py-1 text-blue-700">
                  Logika: {logicOperator}
                </span>
                {readyConditions.slice(0, 3).map((condition) => (
                  <span key={condition.id} className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700">
                    {conditionSummary(condition)}
                  </span>
                ))}
                {readyConditions.length > 3 && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700">
                    +{readyConditions.length - 3} lainnya
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        </div> {/* End top constrained section */}

        <div className="px-4 sm:px-6">
          <RunningText projects={filteredProjects} />
        </div>

        <div className="mb-8 w-full px-2 sm:px-4">
          <Card className="overflow-hidden border-border/50 shadow-lg rounded-xl">
            <MapComponent projects={filteredProjects} locations={allLocations} className="min-h-[500px] h-[70vh] w-full" />
          </Card>
        </div>

        {/* Project Timeline Overview (Gantt) */}
        <div className="mb-8 w-full px-2 sm:px-4 overflow-x-auto">
          <DashboardGantt projects={filteredProjects} />
        </div>

        <div className="mx-auto max-w-[1600px] px-4 sm:px-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Recent Projects</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((project) => (
              <ProjectListItem key={project.id} project={project} />
            ))}
            {filteredProjects.length === 0 && (
              <div className="col-span-full py-12 text-center text-muted-foreground">
                Tidak ada proyek dengan filter saat ini.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function ProjectListItem({ project }: { project: Project }) {
  const { data: progress } = useProjectProgress(project.id);
  const latestProgress =
    progress && progress.length > 0
      ? [...progress].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
      : null;

  const isDelayed = isDelayedStatus(project.status);
  const isKontraktual = normalizeCategory(project) === "kontraktual";

  const ewsStatus = progress !== undefined ? computeEWSStatus(project, latestProgress) : null;
  const ewsBadge = getEWSBadgeInfo(ewsStatus);
  const deviation = isKontraktual ? getDeviationValue(latestProgress) : null;

  return (
    <Link href={`/projects/${project.id}`}>
      <div className={`group cursor-pointer rounded-xl border p-4 transition-all hover:shadow-md ${
          ewsStatus === 'kritis' ? "border-red-300 bg-red-50/30 hover:border-red-400"
          : ewsStatus === 'overdue' ? "border-orange-300 bg-orange-50/30 hover:border-orange-400"
          : "border-border/60 bg-white hover:border-primary/50"
        }`}>
        <div className="mb-2 flex items-start justify-between">
          <h3 className="font-semibold text-gray-900 transition-colors group-hover:text-primary">
            {project.name}
          </h3>
          <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span
            className={`rounded-sm px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${isKontraktual ? "bg-primary/10 text-primary" : "bg-purple-100 text-purple-600"
              }`}
          >
            {isKontraktual ? "Kontrak" : "Non-K"}
          </span>
          <span
            className={`rounded-sm px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${getStatusBadgeClass(
              project.status,
            )}`}
          >
            {isDelayed && <AlertTriangle className="mr-1 inline h-3 w-3" />}
            {project.status}
          </span>
          {ewsBadge && (
            <span className={`rounded-sm px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider flex items-center gap-1 ${ewsBadge.className}`}>
              <AlertTriangle className="inline h-3 w-3" />
              {ewsBadge.label}
              {deviation !== null && ewsStatus !== 'aman' ? ` ${deviation > 0 ? '+' : ''}${deviation}%` : ''}
            </span>
          )}
          {!isKontraktual && <FileX className="h-3.5 w-3.5 text-purple-500" />}
          {project.startDate && (
            <span className="text-xs text-muted-foreground">
              Started {format(new Date(project.startDate), "MMM yyyy")}
            </span>
          )}
        </div>

        {isKontraktual ? (
          <div className="flex items-end justify-between">
            <div className="mr-4 flex-1">
              <div className="mb-1 flex justify-between text-[10px] font-semibold uppercase text-muted-foreground">
                <span>Progress</span>
                <span>{latestProgress?.actualProgress?.toFixed(1) ?? "0.0"}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                <div
                  className={`h-full transition-all duration-500 ${!latestProgress
                    ? "bg-gray-300"
                    : ewsStatus === 'kritis'
                      ? "bg-red-500"
                      : isDelayed
                        ? "bg-red-500"
                        : latestProgress.actualProgress >= latestProgress.plannedProgress
                          ? "bg-emerald-500"
                          : "bg-amber-500"
                  }`}
                  style={{ width: `${latestProgress?.actualProgress || 0}%` }}
                />
              </div>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase text-muted-foreground">Value</p>
              <p className="font-mono text-sm font-medium text-gray-700">
                {new Intl.NumberFormat("id-ID", {
                  style: "currency",
                  currency: "IDR",
                  notation: "compact",
                }).format(project.contractValue || 0)}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {project.description && (
              <p className="line-clamp-2 text-xs text-muted-foreground">{project.description}</p>
            )}
            {latestProgress && (
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={`h-full transition-all duration-500 ${ewsStatus === 'overdue' ? 'bg-orange-500' : 'bg-purple-500'}`}
                    style={{ width: `${latestProgress.actualProgress || 0}%` }}
                  />
                </div>
                <span className={`text-xs font-medium ${ewsStatus === 'overdue' ? 'text-orange-600' : 'text-purple-600'}`}>
                  {latestProgress.actualProgress.toFixed(0)}%
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </Link>
  );
}
