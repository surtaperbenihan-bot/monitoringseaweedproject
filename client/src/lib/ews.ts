import { type Project } from "@shared/schema";
import { differenceInCalendarDays } from "date-fns";

export type EWSStatus = 'kontrak_habis' | 'kritis' | 'kontrak_segera' | 'waspada' | 'aman' | 'overdue' | null;

/** Threshold in days for "contract ending soon" warning */
export const CONTRACT_WARNING_DAYS = 30;

/**
 * Compute EWS (Early Warning System) status for a project.
 *
 * Kontraktual — priority order (highest → lowest):
 *   1. KONTRAK_HABIS: endDate already passed AND not Done
 *   2. KRITIS: deviation <= -10%
 *   3. KONTRAK_SEGERA: endDate < 30 days away AND not Done
 *   4. WASPADA: -10% < deviation < 0%
 *   5. AMAN: deviation >= 0%
 *
 * Non-Kontraktual:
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
    // --- Contract time checks ---
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let contractExpired = false;
    let contractEndingSoon = false;
    let daysUntilEnd: number | null = null;

    if (project.endDate) {
      const endDate = new Date(project.endDate);
      endDate.setHours(0, 0, 0, 0);
      daysUntilEnd = differenceInCalendarDays(endDate, today);

      if (daysUntilEnd < 0) {
        contractExpired = true;
      } else if (daysUntilEnd <= CONTRACT_WARNING_DAYS) {
        contractEndingSoon = true;
      }
    }

    // Highest priority: contract already expired
    if (contractExpired) return 'kontrak_habis';

    // --- Deviation checks ---
    if (latestProgress) {
      const deviation = latestProgress.actualProgress - latestProgress.plannedProgress;
      if (deviation <= -10) return 'kritis';
    }

    // Contract ending soon (after kritis, before waspada)
    if (contractEndingSoon) return 'kontrak_segera';

    // Deviation-based warnings
    if (latestProgress) {
      const deviation = latestProgress.actualProgress - latestProgress.plannedProgress;
      if (deviation < 0) return 'waspada';
      return 'aman';
    }

    return null;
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
    case 'kontrak_habis':
      return {
        label: 'KONTRAK HABIS',
        shortLabel: 'KH',
        className: 'bg-red-200 text-red-900 animate-critical-blink ring-1 ring-red-400',
      };
    case 'kritis':
      return {
        label: 'KRITIS',
        shortLabel: 'K!',
        className: 'bg-red-100 text-red-700 animate-critical-blink ring-1 ring-red-300',
      };
    case 'kontrak_segera':
      return {
        label: 'KONTRAK SEGERA HABIS',
        shortLabel: 'KS',
        className: 'bg-orange-100 text-orange-800 ring-1 ring-orange-300',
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

/**
 * Get remaining days until contract end. Returns null if no endDate.
 */
export function getContractDaysRemaining(project: Project): number | null {
  if (!project.endDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const endDate = new Date(project.endDate);
  endDate.setHours(0, 0, 0, 0);
  return differenceInCalendarDays(endDate, today);
}
