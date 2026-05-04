import { differenceInCalendarDays } from "date-fns";

const S_CURVE_STEEPNESS = 10;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sigmoid01(x: number, steepness = S_CURVE_STEEPNESS): number {
  return 1 / (1 + Math.exp(-steepness * (x - 0.5)));
}

function normalizedSCurve(x: number): number {
  const normalizedX = clamp(x, 0, 1);
  if (normalizedX <= 0) return 0;
  if (normalizedX >= 1) return 1;

  const s0 = sigmoid01(0);
  const s1 = sigmoid01(1);
  const sx = sigmoid01(normalizedX);
  return (sx - s0) / (s1 - s0);
}

export function calculatePlannedSCurveProgress(day: Date, scheduleStart: Date, scheduleEnd: Date): number {
  if (day <= scheduleStart) return 0;
  if (day >= scheduleEnd) return 100;

  const totalSpanDays = differenceInCalendarDays(scheduleEnd, scheduleStart);
  if (totalSpanDays <= 0) return 100;

  const elapsedDays = differenceInCalendarDays(day, scheduleStart);
  const ratio = elapsedDays / totalSpanDays;
  return normalizedSCurve(ratio) * 100;
}
