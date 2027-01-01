export interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface AgeBreakdown {
  years: number;
  months: number;
  days: number;
}

export type EligibilityStatus = "eligible" | "underage" | "overage" | "no_limit";

export interface AgeCalculationResult {
  valid: true;
  age: AgeBreakdown;
  effectiveMaxAge: number | null;
  status: EligibilityStatus;
  /** Exact calendar difference from the min/max boundary when ineligible */
  difference: AgeBreakdown | null;
  /** YYYY-MM-DD bounds for the eligible DOB window when limits are provided */
  eligibleDobStart: string | null; // Earliest allowed DOB (max age)
  eligibleDobEnd: string | null; // Latest allowed DOB (min age)
}

export interface AgeCalculationError {
  valid: false;
  error: string;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  const map = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return map[month - 1] ?? 30;
}

export function parseIsoDate(raw: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function formatIsoDate(date: CalendarDate): string {
  const y = String(date.year).padStart(4, "0");
  const m = String(date.month).padStart(2, "0");
  const d = String(date.day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(rawIso: string): string {
  const parsed = parseIsoDate(rawIso);
  if (!parsed) return rawIso;
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  return dt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Compares two CalendarDates: -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareDates(a: CalendarDate, b: CalendarDate): -1 | 0 | 1 {
  if (a.year !== b.year) return a.year < b.year ? -1 : 1;
  if (a.month !== b.month) return a.month < b.month ? -1 : 1;
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return 0;
}

/**
 * Subtracts integer years from a CalendarDate, clamping Feb 29 -> Feb 28
 * on non-leap years.
 */
export function subtractYears(date: CalendarDate, years: number): CalendarDate {
  const targetYear = date.year - years;
  const maxDay = daysInMonth(targetYear, date.month);
  return {
    year: targetYear,
    month: date.month,
    day: Math.min(date.day, maxDay),
  };
}

/**
 * Exact Gregorian calendar difference (from -> to), assuming from <= to.
 * Uses real calendar-month borrowing — never divides by 365.25.
 */
export function diffCalendarDates(
  from: CalendarDate,
  to: CalendarDate
): AgeBreakdown {
  let years = to.year - from.year;
  let months = to.month - from.month;
  let days = to.day - from.day;

  let prevMonth = to.month;
  let prevYear = to.year;
  while (days < 0) {
    months -= 1;
    prevMonth -= 1;
    if (prevMonth < 1) {
      prevMonth = 12;
      prevYear -= 1;
    }
    days += daysInMonth(prevYear, prevMonth);
  }

  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return { years, months, days };
}

export function formatBreakdown(b: AgeBreakdown): string {
  const parts: string[] = [];
  parts.push(`${b.years} ${b.years === 1 ? "year" : "years"}`);
  parts.push(`${b.months} ${b.months === 1 ? "month" : "months"}`);
  parts.push(`${b.days} ${b.days === 1 ? "day" : "days"}`);
  return parts.join(", ");
}

export function calculateExamAge(params: {
  dob: string;
  cutoffDate: string;
  minAge?: number | null;
  maxAge?: number | null;
  relaxationYears?: number;
}): AgeCalculationResult | AgeCalculationError {
  const dobDate = parseIsoDate(params.dob);
  const cutoff = parseIsoDate(params.cutoffDate);

  if (!dobDate) {
    return { valid: false, error: "Please enter a valid Date of Birth." };
  }
  if (!cutoff) {
    return { valid: false, error: "Please enter a valid Cut-Off Date." };
  }
  if (compareDates(dobDate, cutoff) === 1) {
    return {
      valid: false,
      error: "Date of Birth cannot be after the Cut-Off Date.",
    };
  }

  const age = diffCalendarDates(dobDate, cutoff);
  const minAge =
    typeof params.minAge === "number" && Number.isFinite(params.minAge) && params.minAge >= 0
      ? Math.floor(params.minAge)
      : null;
  const baseMax =
    typeof params.maxAge === "number" && Number.isFinite(params.maxAge) && params.maxAge >= 0
      ? Math.floor(params.maxAge)
      : null;
  const relaxation =
    typeof params.relaxationYears === "number" &&
    Number.isFinite(params.relaxationYears) &&
    params.relaxationYears > 0
      ? Math.floor(params.relaxationYears)
      : 0;

  const effectiveMaxAge = baseMax !== null ? baseMax + relaxation : null;

  const eligibleDobStart =
    effectiveMaxAge !== null
      ? formatIsoDate(subtractYears(cutoff, effectiveMaxAge))
      : null;
  const eligibleDobEnd =
    minAge !== null ? formatIsoDate(subtractYears(cutoff, minAge)) : null;

  if (minAge === null && effectiveMaxAge === null) {
    return {
      valid: true,
      age,
      effectiveMaxAge: null,
      status: "no_limit",
      difference: null,
      eligibleDobStart: null,
      eligibleDobEnd: null,
    };
  }

  if (minAge !== null && age.years < minAge) {
    const latestAllowed = subtractYears(cutoff, minAge);
    const difference = diffCalendarDates(latestAllowed, dobDate);
    return {
      valid: true,
      age,
      effectiveMaxAge,
      status: "underage",
      difference,
      eligibleDobStart,
      eligibleDobEnd,
    };
  }

  if (effectiveMaxAge !== null) {
    const isOver =
      age.years > effectiveMaxAge ||
      (age.years === effectiveMaxAge && (age.months > 0 || age.days > 0));
    if (isOver) {
      const earliestAllowed = subtractYears(cutoff, effectiveMaxAge);
      const difference =
        compareDates(dobDate, earliestAllowed) === -1
          ? diffCalendarDates(dobDate, earliestAllowed)
          : {
              years: age.years - effectiveMaxAge,
              months: age.months,
              days: age.days,
            };
      return {
        valid: true,
        age,
        effectiveMaxAge,
        status: "overage",
        difference,
        eligibleDobStart,
        eligibleDobEnd,
      };
    }
  }

  return {
    valid: true,
    age,
    effectiveMaxAge,
    status: "eligible",
    difference: null,
    eligibleDobStart,
    eligibleDobEnd,
  };
}
