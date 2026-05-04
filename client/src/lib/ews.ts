import { type Project } from "@shared/schema";

export type EWSStatus = 'kritis' | 'waspada' | 'aman' | 'overdue' | null;

/**
 * Compute EWS (Early Warning System) status for a project.
 *
 * Kontraktual: based on deviation (actual - planned) from latest progress log.
 *   - KRITIS: deviation <= -10%
 *   - WASPADA: -10% < deviation < 0%
 *   - AMAN: deviation >= 0%
 *
 * Non-Kontraktual: based on whether project is past endDate and not 100% complete.
 *   - OVERDUE: today >= endDate AND actualProgress < 100%
 */
export function computeEWSStatus(
  project: Project,
  latestProgress: { actualProgress: number; plannedProgress: number } | null
): EWSStatus {
  const isKontraktual = (project.category || 'kontraktual') !== 'non-kontraktual';
  const status = (project.status || '').trim().toLowerCase();
  const isDone = status === 'done' || status === 'completed';

  if (isDone) return null;

  if (isKontraktual) {
    if (!latestProgress) return null;
    const deviation = latestProgress.actualProgress - latestProgress.plannedProgress;
    if (deviation <= -10) return 'kritis';
    if (deviation < 0) return 'waspada';
    return 'aman';
  } else {
    // Non-kontraktual: check overdue
    if (!project.endDate) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(project.endDate);
    endDate.setHours(0, 0, 0, 0);
    const actualProgress = latestProgress?.actualProgress ?? 0;
    if (today >= endDate && actualProgress < 100) return 'overdue';
    return null;
  }
}

/**
 * Get badge display info for an EWS status.
 */
export function getEWSBadgeInfo(ewsStatus: EWSStatus): {
  label: string;
  shortLabel: string;
  className: string;
} | null {
  switch (ewsStatus) {
    case 'kritis':
      return {
        label: 'KRITIS',
        shortLabel: 'K!',
        className: 'bg-red-100 text-red-700 animate-critical-blink ring-1 ring-red-300',
      };
    case 'waspada':
      return {
        label: 'WASPADA',
        shortLabel: 'W',
        className: 'bg-amber-100 text-amber-700 ring-1 ring-amber-300',
      };
    case 'overdue':
      return {
        label: 'OVERDUE',
        shortLabel: 'OD',
        className: 'bg-orange-100 text-orange-700 animate-overdue-blink ring-1 ring-orange-300',
      };
    default:
      return null;
  }
}

/**
 * Get deviation value from latest progress log (rounded to 1 decimal).
 */
export function getDeviationValue(
  latestProgress: { actualProgress: number; plannedProgress: number } | null
): number | null {
  if (!latestProgress) return null;
  return Math.round((latestProgress.actualProgress - latestProgress.plannedProgress) * 10) / 10;
}
