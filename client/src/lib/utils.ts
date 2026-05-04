import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function isProjectDelayed(endDate: string | undefined | null, status: string | undefined | null): boolean {
  if (!endDate) return false;
  const end = new Date(endDate);
  const now = new Date();
  
  // Reset time to start of day for accurate day-only comparison
  end.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);

  const isPastEndDate = now > end;
  
  const currentStatus = status?.trim().toLowerCase();
  const isDone = currentStatus === "done" || currentStatus === "completed";

  return isPastEndDate && !isDone;
}
