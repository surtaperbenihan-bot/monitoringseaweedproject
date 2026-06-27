import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { differenceInCalendarDays, startOfDay } from "date-fns";
import { type Project, type Location } from "@shared/schema";
import { Link } from "wouter";
import { ArrowRight, MapPin } from "lucide-react";

export type SymbologyField = "status" | "daysRemaining" | "projectTheme";

const SYMBOLOGY_FIELD_LABEL: Record<SymbologyField, string> = {
  status: "Status",
  daysRemaining: "Days Remaining",
  projectTheme: "Tema Proyek",
};

const STATUS_COLOR_MAP: Record<string, string> = {
  Done: "#16a34a",
  Completed: "#16a34a",
  "In Progress": "#2563eb",
  Upcoming: "#64748b",
  Delayed: "#dc2626",
  Postponed: "#ca8a04",
};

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

const DAYS_LEVEL_COLOR_BY_LEVEL: Record<number, string> = {
  1: "#7f1d1d", // 1-5 hari (merah tua)
  2: "#dc2626", // 6-10 hari (merah)
  3: "#f97316", // 11-15 hari (oranye)
  4: "#facc15", // 16-20 hari (kuning)
  5: "#16a34a", // >20 hari (hijau)
};

const delayedBlinkIcon = L.divIcon({
  className: "custom-div-icon",
  html: `<div class="marker-pin-delayed"></div><div class="marker-pin-delayed-pulse"></div>`,
  iconSize: [30, 42],
  iconAnchor: [15, 42],
  popupAnchor: [0, -30],
});

type ProjectSymbolInfo = {
  key: string;
  label: string;
  color: string;
  sort: number;
  valueText: string;
};

const customIconCache = new Map<string, L.DivIcon>();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeHexColor(color: string): string {
  const fallback = "#2563eb";
  if (!color) return fallback;
  const trimmed = color.trim();
  if (!/^#([0-9A-Fa-f]{6})$/.test(trimmed)) return fallback;
  return trimmed;
}

function brightenColor(color: string, amount = 20): string {
  const normalized = normalizeHexColor(color);
  const red = parseInt(normalized.slice(1, 3), 16);
  const green = parseInt(normalized.slice(3, 5), 16);
  const blue = parseInt(normalized.slice(5, 7), 16);

  const nextRed = clamp(red + amount, 0, 255).toString(16).padStart(2, "0");
  const nextGreen = clamp(green + amount, 0, 255).toString(16).padStart(2, "0");
  const nextBlue = clamp(blue + amount, 0, 255).toString(16).padStart(2, "0");
  return `#${nextRed}${nextGreen}${nextBlue}`;
}

function getColorMarkerIcon(color: string): L.DivIcon {
  const normalizedColor = normalizeHexColor(color);
  const cached = customIconCache.get(normalizedColor);
  if (cached) return cached;

  const brightColor = brightenColor(normalizedColor, 24);
  const icon = L.divIcon({
    className: "custom-div-icon",
    html: `
      <svg width="30" height="50" viewBox="0 0 30 50" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="customPinGrad-${normalizedColor.slice(1)}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:${brightColor};stop-opacity:1" />
            <stop offset="100%" style="stop-color:${normalizedColor};stop-opacity:1" />
          </linearGradient>
          <filter id="customPinShadow">
            <feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity="0.35"/>
          </filter>
        </defs>
        <path d="M15 2 C8 2, 3 10, 3 20 C3 28, 8 35, 15 48 C22 35, 27 28, 27 20 C27 10, 22 2, 15 2 Z"
              fill="url(#customPinGrad-${normalizedColor.slice(1)})"
              stroke="white"
              stroke-width="2"
              filter="url(#customPinShadow)"/>
        <circle cx="15" cy="20" r="8" fill="white" opacity="0.95"/>
        <circle cx="15" cy="20" r="5" fill="${normalizedColor}"/>
      </svg>
    `,
    iconSize: [30, 50],
    iconAnchor: [15, 48],
    popupAnchor: [0, -48],
  });

  customIconCache.set(normalizedColor, icon);
  return icon;
}

/**
 * Create a location marker icon that shows the project count badge.
 */
const locationIconCache = new Map<string, L.DivIcon>();

function getLocationMarkerIcon(color: string, projectCount: number): L.DivIcon {
  const normalizedColor = normalizeHexColor(color);
  const cacheKey = `${normalizedColor}-${projectCount}`;
  const cached = locationIconCache.get(cacheKey);
  if (cached) return cached;

  const brightColor = brightenColor(normalizedColor, 24);
  const icon = L.divIcon({
    className: "custom-div-icon",
    html: `
      <svg width="36" height="56" viewBox="0 0 36 56" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="locPinGrad-${normalizedColor.slice(1)}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:${brightColor};stop-opacity:1" />
            <stop offset="100%" style="stop-color:${normalizedColor};stop-opacity:1" />
          </linearGradient>
          <filter id="locPinShadow">
            <feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity="0.35"/>
          </filter>
        </defs>
        <path d="M18 2 C10 2, 4 11, 4 22 C4 31, 10 39, 18 54 C26 39, 32 31, 32 22 C32 11, 26 2, 18 2 Z"
              fill="url(#locPinGrad-${normalizedColor.slice(1)})"
              stroke="white"
              stroke-width="2.5"
              filter="url(#locPinShadow)"/>
        <circle cx="18" cy="21" r="10" fill="white" opacity="0.95"/>
        <text x="18" y="25" text-anchor="middle" font-size="12" font-weight="bold" fill="${normalizedColor}" font-family="system-ui, sans-serif">${projectCount}</text>
      </svg>
    `,
    iconSize: [36, 56],
    iconAnchor: [18, 54],
    popupAnchor: [0, -54],
  });

  locationIconCache.set(cacheKey, icon);
  return icon;
}

function parseIsoDate(dateValue?: string | null): Date | null {
  if (!dateValue || !dateValue.trim()) return null;
  const parsed = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function getDaysRemaining(project: Project, today: Date): number | null {
  const endDate = parseIsoDate(project.endDate);
  if (!endDate) return null;
  return differenceInCalendarDays(endDate, today);
}

function getDaysLevel(daysRemaining: number): number {
  if (daysRemaining <= 0) return 0;
  if (daysRemaining <= 5) return 1;
  if (daysRemaining <= 10) return 2;
  if (daysRemaining <= 15) return 3;
  if (daysRemaining <= 20) return 4;
  return 5;
}

function getDaysLevelColor(level: number): string {
  if (level <= 0) return DAYS_LEVEL_COLOR_BY_LEVEL[1];
  return DAYS_LEVEL_COLOR_BY_LEVEL[level] || DAYS_LEVEL_COLOR_BY_LEVEL[5];
}

// Curated palette for project themes — visually distinct and vibrant
const THEME_COLORS = [
  "#e11d48", // rose-600
  "#7c3aed", // violet-600
  "#0891b2", // cyan-600
  "#059669", // emerald-600
  "#d97706", // amber-600
  "#2563eb", // blue-600
  "#c026d3", // fuchsia-600
  "#0d9488", // teal-600
  "#ea580c", // orange-600
  "#4f46e5", // indigo-600
  "#65a30d", // lime-600
  "#db2777", // pink-600
];

function getThemeColor(theme: string): string {
  // Simple hash to pick a consistent color from palette
  let hash = 0;
  for (let i = 0; i < theme.length; i++) {
    hash = ((hash << 5) - hash + theme.charCodeAt(i)) | 0;
  }
  return THEME_COLORS[Math.abs(hash) % THEME_COLORS.length];
}

function normalizeCategory(project: Pick<Project, "category">): string {
  return project.category === "non-kontraktual" ? "non-kontraktual" : "kontraktual";
}

function formatCategoryLabel(category: Project["category"]): string {
  return category === "non-kontraktual" ? "Non-Kontraktual" : "Kontraktual";
}

function getProjectSymbolInfo(
  project: Project,
  field: SymbologyField,
  today: Date,
): ProjectSymbolInfo {
  if (field === "status") {
    const statusRaw = project.status?.trim() || "Tanpa Status";
    const statusNormalized = normalizeStatus(statusRaw);
    const displayStatus = statusNormalized === "done" ? "Done" : statusRaw;
    return {
      key: `status-${displayStatus.toLowerCase().replace(/\s+/g, "-")}`,
      label: displayStatus,
      color:
        STATUS_COLOR_MAP[displayStatus] ||
        (isDoneStatus(statusRaw)
          ? "#16a34a"
          : isDelayedStatus(statusRaw)
            ? "#dc2626"
            : isPostponedStatus(statusRaw)
              ? "#ca8a04"
              : isInProgressStatus(statusRaw)
                ? "#2563eb"
                : isUpcomingStatus(statusRaw)
                  ? "#64748b"
                  : "#64748b"),
      sort: isDelayedStatus(statusRaw)
        ? 1
        : isPostponedStatus(statusRaw)
          ? 2
          : isUpcomingStatus(statusRaw)
            ? 3
            : isInProgressStatus(statusRaw)
              ? 4
              : isDoneStatus(statusRaw)
                ? 5
                : 6,
      valueText: displayStatus,
    };
  }

  if (field === "projectTheme") {
    const theme = project.projectTheme?.trim() || "";
    if (!theme) {
      return {
        key: "theme-none",
        label: "Tanpa Tema",
        color: "#94a3b8",
        sort: 999,
        valueText: "Tanpa Tema",
      };
    }
    // Deterministic color from theme name via simple hash
    const themeColor = getThemeColor(theme);
    return {
      key: `theme-${theme.toLowerCase().replace(/\s+/g, "-")}`,
      label: theme,
      color: themeColor,
      sort: 0,
      valueText: theme,
    };
  }

  const daysRemaining = getDaysRemaining(project, today);

  if (daysRemaining === null) {
    return {
      key: "days-non-project",
      label: "Non Project",
      color: "#94a3b8",
      sort: 999,
      valueText: "Non Project",
    };
  }

  const level = getDaysLevel(daysRemaining);
  const levelLabel =
    level === 0
      ? "<=0"
      : level === 1
        ? "1-5"
        : level === 2
          ? "6-10"
          : level === 3
            ? "11-15"
            : level === 4
              ? "16-20"
              : ">20";

  return {
    key: `days-level-${level}`,
    label: levelLabel,
    color: getDaysLevelColor(level),
    sort: level,
    valueText: `${daysRemaining} hari`,
  };
}

function getProjectMarkerIcon(
  project: Project,
  symbol: ProjectSymbolInfo,
  _field: SymbologyField,
): L.Icon | L.DivIcon {
  if (isDelayedStatus(project.status)) {
    return delayedBlinkIcon;
  }
  return getColorMarkerIcon(symbol.color);
}

/**
 * Status priority for determining the "most critical" project at a location.
 * Lower number = more critical.
 */
function getStatusPriority(status?: string | null): number {
  if (isDelayedStatus(status)) return 1;
  if (isInProgressStatus(status)) return 3;
  if (isPostponedStatus(status)) return 4;
  if (isUpcomingStatus(status)) return 5;
  if (isDoneStatus(status)) return 6;
  return 2; // unknown statuses are treated as potentially critical
}

/**
 * Get the most critical project in a group (lowest priority number).
 */
function getMostCriticalProject(projects: Project[]): Project | null {
  if (projects.length === 0) return null;
  return projects.reduce((most, current) => {
    const mostPriority = getStatusPriority(most.status);
    const currentPriority = getStatusPriority(current.status);
    return currentPriority < mostPriority ? current : most;
  });
}

/**
 * Group projects by their locationId.
 * Returns location groups (projects with a locationId) and orphan projects (no locationId).
 */
type LocationGroup = {
  location: Location;
  projects: Project[];
};

function groupProjectsByLocation(
  projects: Project[],
  locations: Location[]
): { groups: LocationGroup[]; orphans: Project[] } {
  const locationMap = new Map<number, Location>();
  locations.forEach((loc) => locationMap.set(loc.id, loc));

  const groupMap = new Map<number, Project[]>();
  const orphans: Project[] = [];

  projects.forEach((project) => {
    if (project.locationId && locationMap.has(project.locationId)) {
      if (!groupMap.has(project.locationId)) {
        groupMap.set(project.locationId, []);
      }
      groupMap.get(project.locationId)!.push(project);
    } else {
      orphans.push(project);
    }
  });

  const groups: LocationGroup[] = [];
  groupMap.forEach((projectList, locationId) => {
    const location = locationMap.get(locationId)!;
    groups.push({ location, projects: projectList });
  });

  return { groups, orphans };
}


interface MapComponentProps {
  projects: Project[];
  locations?: Location[];
  className?: string;
  center?: [number, number];
  zoom?: number;
  minimal?: boolean;
}

function MapInstanceBridge({ onReady }: { onReady: (map: L.Map) => void }) {
  const map = useMap();

  useEffect(() => {
    onReady(map);
  }, [map, onReady]);

  return null;
}

export default function MapComponent({
  projects,
  locations: locationsList,
  className = "h-[400px] w-full rounded-2xl overflow-hidden shadow-lg",
  center = [-4.0, 115.0],
  zoom = 5,
  minimal = false,
}: MapComponentProps) {
  const [symbologyField, setSymbologyField] = useState<SymbologyField>("status");
  const [hoveredProjectId, setHoveredProjectId] = useState<number | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const [isMapControlsCollapsed, setIsMapControlsCollapsed] = useState(true);

  const today = useMemo(() => startOfDay(new Date()), []);

  // Group projects by location (only in non-minimal mode)
  const { groups: locationGroups, orphans: orphanProjects } = useMemo(() => {
    if (minimal || !locationsList) {
      return { groups: [], orphans: projects };
    }
    return groupProjectsByLocation(projects, locationsList);
  }, [projects, locationsList, minimal]);

  useEffect(() => {
    if (selectedProjectId === null) return;
    if (!projects.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId(null);
    }
  }, [projects, selectedProjectId]);

  useEffect(() => {
    if (hoveredProjectId === null) return;
    if (!projects.some((project) => project.id === hoveredProjectId)) {
      setHoveredProjectId(null);
    }
  }, [projects, hoveredProjectId]);

  const symbolByProjectId = useMemo(() => {
    const mapping = new Map<number, ProjectSymbolInfo>();
    projects.forEach((project) => {
      mapping.set(project.id, getProjectSymbolInfo(project, symbologyField, today));
    });
    return mapping;
  }, [projects, symbologyField, today]);

  const legendItems = useMemo(() => {
    if (symbologyField === "daysRemaining") {
      return [
        { key: "legend-delayed", label: "Delayed", color: "#dc2626", sort: -1, valueText: "Delayed" },
        { key: "legend-1-5", label: "1-5", color: "#7f1d1d", sort: 1, valueText: "1-5" },
        { key: "legend-6-10", label: "6-10", color: "#dc2626", sort: 2, valueText: "6-10" },
        { key: "legend-11-15", label: "11-15", color: "#f97316", sort: 3, valueText: "11-15" },
        { key: "legend-15-20", label: "15-20", color: "#facc15", sort: 4, valueText: "15-20" },
        { key: "legend->20", label: ">20", color: "#16a34a", sort: 5, valueText: ">20" },
        { key: "legend-non-project", label: "Non Project", color: "#94a3b8", sort: 6, valueText: "Non Project" },
      ] satisfies ProjectSymbolInfo[];
    }

    const byKey = new Map<string, ProjectSymbolInfo>();
    projects.forEach((project) => {
      const symbol = symbolByProjectId.get(project.id);
      if (!symbol || byKey.has(symbol.key)) return;
      byKey.set(symbol.key, symbol);
    });

    const items = Array.from(byKey.values()).sort((left, right) => {
      if (left.sort !== right.sort) return left.sort - right.sort;
      return left.label.localeCompare(right.label, "id-ID");
    });

    return items;
  }, [projects, symbolByProjectId, symbologyField]);

  const hoveredProject = useMemo(
    () => projects.find((project) => project.id === hoveredProjectId) || null,
    [projects, hoveredProjectId],
  );
  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId) || null,
    [projects, selectedProjectId],
  );
  const activeInfoProject = hoveredProject || selectedProject;
  const activeInfoSymbol = activeInfoProject ? symbolByProjectId.get(activeInfoProject.id) || null : null;
  const infoSourceLabel = hoveredProject ? "Hover" : selectedProject ? "Terpilih" : "Tidak ada";
  const activeInfoDaysRemaining = activeInfoProject ? getDaysRemaining(activeInfoProject, today) : null;
  const legendTitle = symbologyField === "daysRemaining" ? "Days Remaining" : "Status";

  const formatCurrency = (value: number | null | undefined): string => {
    if (value === null || value === undefined) return "-";
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(value);
  };

  /**
   * Get the marker icon for a location group based on the most critical project.
   */
  function getLocationGroupIcon(group: LocationGroup): L.DivIcon {
    const criticalProject = getMostCriticalProject(group.projects);
    if (!criticalProject) return getLocationMarkerIcon("#64748b", group.projects.length);

    // If there's a delayed project, use the blink icon
    const hasDelayed = group.projects.some((p) => isDelayedStatus(p.status));
    if (hasDelayed) return delayedBlinkIcon;

    const symbol = symbolByProjectId.get(criticalProject.id) || getProjectSymbolInfo(criticalProject, symbologyField, today);
    return getLocationMarkerIcon(symbol.color, group.projects.length);
  }

  return (
    <div className={`relative ${className}`}>
      <MapContainer
        center={center as any}
        zoom={zoom}
        scrollWheelZoom
        className="h-full w-full z-0"
        attributionControl={false}
        zoomControl={false}
        maxZoom={22}
      >
        <MapInstanceBridge onReady={setMapInstance} />
        <TileLayer
          attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' as any}
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxNativeZoom={19}
          maxZoom={22}
        />
        <MarkerClusterGroup
          chunkedLoading
          maxClusterRadius={40}
          spiderfyOnMaxZoom={true}
          spiderfyDistanceMultiplier={2}
          showCoverageOnHover={false}
          zoomToBoundsOnClick={true}
          iconCreateFunction={(cluster: any) => {
            const count = cluster.getChildCount();
            let sizeClass = "marker-cluster-small";
            if (count >= 100) sizeClass = "marker-cluster-large";
            else if (count >= 10) sizeClass = "marker-cluster-medium";
            return L.divIcon({
              html: `<div><span>${count}</span></div>`,
              className: `marker-cluster ${sizeClass}`,
              iconSize: L.point(40, 40),
            });
          }}
        >
          {/* Location-based markers (grouped) */}
          {locationGroups.map((group) => {
            const { location, projects: groupProjects } = group;
            const criticalProject = getMostCriticalProject(groupProjects);

            return (
              <Marker
                key={`loc-${location.id}`}
                position={[location.latitude, location.longitude]}
                icon={getLocationGroupIcon(group) as any}
                eventHandlers={{
                  click: () => {
                    if (criticalProject) setSelectedProjectId(criticalProject.id);
                    if (mapInstance) {
                      mapInstance.flyTo(
                        [location.latitude, location.longitude],
                        Math.max(mapInstance.getZoom(), 14),
                        { animate: true, duration: 0.8 }
                      );
                    }
                  },
                  mouseover: () => {
                    if (criticalProject) setHoveredProjectId(criticalProject.id);
                  },
                  mouseout: () => {
                    if (criticalProject) {
                      setHoveredProjectId((current) =>
                        current === criticalProject.id ? null : current
                      );
                    }
                  },
                }}
              >
                {/* @ts-ignore */}
                <Popup className="font-sans" maxWidth={340} minWidth={280}>
                  <div className="p-1 min-w-[260px]">
                    {/* Location header */}
                    <div className="mb-2 flex items-center gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 flex-shrink-0">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                          <circle cx="12" cy="10" r="3"/>
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-800 leading-tight">{location.name}</h3>
                        {location.address && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{location.address}</p>
                        )}
                      </div>
                    </div>

                    {/* Project count */}
                    <div className="mb-2 text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                      {groupProjects.length} Proyek di lokasi ini
                    </div>

                    {/* Project list */}
                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
                      {groupProjects.map((project) => {
                        const symbol = symbolByProjectId.get(project.id) || getProjectSymbolInfo(project, symbologyField, today);
                        const isKontraktual = normalizeCategory(project) === "kontraktual";

                        return (
                          <div
                            key={project.id}
                            className="rounded-lg border border-slate-100 bg-slate-50/50 p-2 hover:bg-slate-100/80 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-800 truncate">{project.name}</p>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                      isKontraktual ? "bg-blue-100 text-blue-600" : "bg-orange-100 text-orange-600"
                                    }`}
                                  >
                                    {isKontraktual ? "KONTRAK" : "NON-K"}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${getStatusBadgeClass(project.status)}`}
                                  >
                                    {project.status}
                                  </span>
                                </div>
                              </div>
                              <Link href={`/projects/${project.id}`} className="flex-shrink-0">
                                <button
                                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-white transition-colors ${
                                    isKontraktual ? "bg-primary hover:bg-primary/90" : "bg-orange-500 hover:bg-orange-600"
                                  }`}
                                >
                                  Detail
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Orphan project markers (no location assigned) — individual markers */}
          {orphanProjects.map((project) => {
            const symbol = symbolByProjectId.get(project.id) || getProjectSymbolInfo(project, symbologyField, today);
            const isKontraktual = normalizeCategory(project) === "kontraktual";

            return (
              <Marker
                key={project.id}
                position={[project.latitude, project.longitude]}
                icon={getProjectMarkerIcon(project, symbol, symbologyField) as any}
                eventHandlers={{
                  click: () => {
                    setSelectedProjectId(project.id);
                    if (mapInstance) {
                      mapInstance.flyTo([project.latitude, project.longitude], Math.max(mapInstance.getZoom(), 14), {
                        animate: true,
                        duration: 0.8,
                      });
                    }
                  },
                  mouseover: () => setHoveredProjectId(project.id),
                  mouseout: () => setHoveredProjectId((current) => (current === project.id ? null : current)),
                }}
              >
                {/* @ts-ignore */}
                <Popup className="font-sans">
                  <div className="p-1 min-w-[200px]">
                    <h3 className="mb-1 text-lg font-bold text-primary">{project.name}</h3>
                    <div className="mb-1.5 flex items-center gap-1 text-[11px] text-slate-500 bg-slate-50 rounded px-1.5 py-0.5">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                        <circle cx="12" cy="10" r="3"/>
                      </svg>
                      Tanpa lokasi master
                    </div>
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${isKontraktual ? "bg-blue-100 text-blue-600" : "bg-orange-100 text-orange-600"
                            }`}
                        >
                          {isKontraktual ? "KONTRAK" : "NON-K"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${getStatusBadgeClass(
                            project.status,
                          )}`}
                        >
                          {project.status}
                        </span>
                      </div>
                      <span className="text-xs text-gray-500">ID: #{project.id}</span>
                    </div>
                    <div className="mb-2 rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                      {SYMBOLOGY_FIELD_LABEL[symbologyField]}:{" "}
                      <span className="font-semibold">{symbol.label}</span>
                    </div>
                    <Link href={`/projects/${project.id}`} className="block w-full">
                      <button
                        className={`flex w-full items-center justify-center gap-2 rounded-lg py-2 text-sm text-white transition-colors ${isKontraktual ? "bg-primary hover:bg-primary/90" : "bg-orange-500 hover:bg-orange-600"
                          }`}
                      >
                        Lihat Detail
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </Link>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MarkerClusterGroup>
      </MapContainer>

      {!minimal && (
        <>
          <div className="pointer-events-none absolute left-3 top-3 z-30 max-w-[280px] rounded-md border border-slate-200 bg-white/95 p-3 shadow-lg">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Info Objek ({infoSourceLabel})
            </div>
            {activeInfoProject ? (
              <div className="space-y-1 text-xs text-slate-700">
                <div>
                  Judul: <span className="font-medium">{activeInfoProject.name}</span>
                </div>
                <div>
                  Status: <span className="font-medium">{activeInfoProject.status}</span>
                </div>
                <div>
                  Nilai: <span className="font-medium">{formatCurrency(activeInfoProject.contractValue)}</span>
                </div>
                <div>
                  Days Remaining:{" "}
                  <span className="font-medium">
                    {normalizeCategory(activeInfoProject) === "non-kontraktual"
                      ? "-"
                      : activeInfoDaysRemaining === null
                        ? "-"
                        : `${activeInfoDaysRemaining} hari`}
                  </span>
                </div>
                {activeInfoSymbol && symbologyField === "daysRemaining" && (
                  <div>
                    Kelas Simbologi: <span className="font-medium">{activeInfoSymbol.label}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-600">Arahkan kursor atau klik marker untuk melihat detail.</div>
            )}
          </div>

          <div className="pointer-events-none absolute right-3 top-3 z-30 max-w-[240px] rounded-md border border-slate-200 bg-white/95 p-3 shadow-lg">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {legendTitle}
            </div>
            <div className="space-y-1.5 text-xs text-slate-700">
              {legendItems.map((item) => (
                <div key={item.key} className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-sm border border-slate-300"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
              ))}
              {legendItems.length === 0 && <div className="text-slate-500">Belum ada data legend.</div>}
            </div>
          </div>

          <div className="pointer-events-auto absolute bottom-3 right-3 z-30 w-[120px] rounded-md border border-slate-200 bg-white/95 p-2 shadow-lg">
            <div className="mb-1 flex items-center justify-between gap-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Map Controls</div>
              <button
                type="button"
                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setIsMapControlsCollapsed((prev) => !prev)}
                aria-label={isMapControlsCollapsed ? "Expand map controls" : "Collapse map controls"}
              >
                {isMapControlsCollapsed ? "Show" : "Hide"}
              </button>
            </div>

            {!isMapControlsCollapsed && (
              <>
                <div className="grid grid-cols-3 gap-1">
                  <div />
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.panBy([0, -140])}
                    aria-label="Pan up"
                  >
                    ▲
                  </button>
                  <div />
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.panBy([-140, 0])}
                    aria-label="Pan left"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.setView(center as any, zoom)}
                    aria-label="Reset view"
                  >
                    ⌂
                  </button>
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.panBy([140, 0])}
                    aria-label="Pan right"
                  >
                    ▶
                  </button>
                  <div />
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.panBy([0, 140])}
                    aria-label="Pan down"
                  >
                    ▼
                  </button>
                  <div />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.zoomIn()}
                    aria-label="Zoom in"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => mapInstance?.zoomOut()}
                    aria-label="Zoom out"
                  >
                    -
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="pointer-events-auto absolute bottom-3 left-3 z-30 w-[250px] rounded-md border border-slate-200 bg-white/95 p-3 shadow-lg">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Symbology By
            </div>
            <select
              value={symbologyField}
              onChange={(event) => setSymbologyField(event.target.value as SymbologyField)}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-primary focus:outline-none"
            >
              <option value="status">Status</option>
              <option value="daysRemaining">Days Remaining</option>
              <option value="projectTheme">Tema Proyek</option>
            </select>
          </div>
        </>
      )}
    </div>
  );
}
