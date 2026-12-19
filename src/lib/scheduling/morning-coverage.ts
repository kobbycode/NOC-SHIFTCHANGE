/** Morning coverage dates follow the shift scheduling timezone. */
export function morningCoverageDate(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid shift date.");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function isWeekendCoverageDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value &&
    (date.getUTCDay() === 0 || date.getUTCDay() === 6);
}

export function coverageScope(shiftType: string, scheduledStart: string): { kind: "weekday" | "weekend"; date: string } | null {
  if (shiftType !== "morning") return null;
  const date = morningCoverageDate(scheduledStart);
  return { kind: isWeekendCoverageDate(date) ? "weekend" : "weekday", date };
}

export function morningCoverageState(input: {
  listed: boolean; activeTechnician: boolean; paired: boolean; hasAttendance: boolean; markedAbsent: boolean;
}): "not_eligible" | "present" | "absent" | "ready" {
  if (!input.listed || !input.activeTechnician || input.paired) return "not_eligible";
  if (input.hasAttendance) return "present";
  if (input.markedAbsent) return "absent";
  return "ready";
}
