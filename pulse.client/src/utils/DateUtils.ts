import { locale, t } from "./Language";
export type DateKey = string; // "2026-07-25"

export interface UtcDateRange {
    startUtc: Date;
    endUtc: Date;
}

export function toDateKey(date: Date): DateKey {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

export function fromDateKey(dateKey: DateKey): Date {
    const [year, month, day] = dateKey.split("-").map(Number);

    return new Date(year, month - 1, day);
}

export const periods = {
    day: { label: "Daily", months: 0 },
    month: { label: "Monthly", months: 1, reflection: "MonthlyReflection" },
    quarter: { label: "Quarterly", months: 3, reflection: "QuarterlyReflection" },
    year: { label: "Yearly", months: 12, reflection: "YearlyReflection" }
} as const;

export type Period = keyof typeof periods;
export type ReportPeriod = Exclude<Period, "day">;

export function periodKey(date: Date, period: Period): DateKey {
    if (period === "day") return toDateKey(date);
    const months = periods[period].months;
    return toDateKey(new Date(date.getFullYear(), date.getMonth() - date.getMonth() % months, 1));
}

export function previousPeriod(date: DateKey, period: ReportPeriod) {
    const first = fromDateKey(date);
    first.setMonth(first.getMonth() - periods[period].months);
    return toDateKey(first);
}

export function periodTitle(date: Date, period: ReportPeriod) {
    if (period === "year") return String(date.getFullYear());
    if (period === "quarter") return "Q" + (Math.floor(date.getMonth() / 3) + 1) + " " + date.getFullYear();
    return date.toLocaleDateString(locale, { month: "long" });
}

// Returns the UTC range covering exactly one local calendar day.
export function getLocalDayUtcRange(date = new Date()): UtcDateRange {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    end.setHours(0, 0, 0, 0);

    return {
        startUtc: start,
        endUtc: end,
    };
}

export function isFuture(date: Date): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const check = new Date(date);
    check.setHours(0, 0, 0, 0);

    return check > today;
}

export function isToday(date: Date): boolean {
    const today = new Date();

    return isSameDay(date, today);
}

export function isSameDay(dateA: Date, dateB: Date) {
    return (
        dateA.getFullYear() === dateB.getFullYear() &&
        dateA.getMonth() === dateB.getMonth() &&
        dateA.getDate() === dateB.getDate()
    );
}

//01:51:00
//13.933333333333334
// -> 3h 14m
export function getHoursAndMinutesStrFromTime(time: number | string): string {

    let hours: number;
    let minutes: number;

    if (typeof time === "number") {
        hours = Math.floor(time);
        minutes = Math.round((time - hours) * 60);
    } else {
        const [h, m] = time.split(":").map(Number);
        hours = h;
        minutes = m;
    }

    return hours.toLocaleString(locale) + t("h") + " " + minutes.toLocaleString(locale) + t("m");
}
