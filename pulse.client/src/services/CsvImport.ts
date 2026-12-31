import { t } from "../utils/Language";
import { parse } from "csv-parse/browser/esm/sync";
import type { ActivityLogData, ActivityType } from "../models/ActivityLogData";
import type { MetricReading } from "../repositories/MetricsRepository/MetricCache";
import { fromDateKey, toDateKey } from "../utils/DateUtils";

export interface CsvImport {
    kind: "nutrition" | "workouts" | "measurements";
    dates: string[];
    count: number;
    skipped: number;
    readings: MetricReading[];
}

type Row = Record<string, string>;

const nutrients = {
    Nutrition_Calories: "Energy (kcal)",
    Nutrition_Protein: "Protein (g)",
    Nutrition_Carbs: "Carbs (g)",
    Nutrition_Fat: "Fat (g)"
} as const;

export function parseCsv(csv: string): CsvImport {
    let rows: Row[];
    try {
        rows = parse<Row>(csv, {
            columns: true, bom: true, trim: true, skip_empty_lines: true,
            record_delimiter: ["\r\n", "\n", "\r"]
        });
    } catch {
        throw new Error(t("Check that this is the original CSV export with one header row."));
    }
    const header = Object.keys(rows[0] ?? {});
    const today = toDateKey(new Date());
    if (header.includes("Date") && Object.values(nutrients).every(name => header.includes(name))) {
        if (header.some(name => /^(diary )?group$/i.test(name)))
            throw new Error(t("Export daily nutrition totals with diary group rows turned off."));
        return nutrition(rows, today);
    }
    if (["title", "start_time", "end_time", "exercise_title", "duration_seconds"].every(name => header.includes(name)))
        return workouts(rows, today);
    if (["date", "weight_kg", "fat_percent"].every(name => header.includes(name)))
        return measurements(rows, today);
    throw new Error(t("Choose a Cronometer Daily Nutrition CSV or a Hevy workout or measurement CSV."));
}

function number(value: string, row: number) {
    if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(Number(value)))
        throw new Error(t("Check the numbers on row {0}.", row + 2));
    return Number(value);
}

function nutrition(rows: Row[], today: string): CsvImport {
    const dates = new Set<string>();
    const readings: MetricReading[] = [];
    const ids = Object.keys(nutrients) as (keyof typeof nutrients)[];
    for (const [i, row] of rows.entries()) {
        const date = row.Date;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || toDateKey(fromDateKey(date)) !== date)
            throw new Error(t("Check the date on row {0}.", i + 2));
        if (date > today || ids.every(id => !row[nutrients[id]])) continue;
        if (dates.has(date)) throw new Error(t("Repeated date on row {0}. Export daily totals without diary groups.", i + 2));
        const day = ids.map(id => ({ date, id, value: number(row[nutrients[id]], i) }));
        if (day.every(reading => reading.value === 0)) continue;
        dates.add(date);
        readings.push(...day);
    }
    if (!dates.size) throw new Error(t("No logged nutrition days found through today."));
    return { kind: "nutrition", dates: [...dates].sort(), readings, count: dates.size, skipped: rows.length - dates.size };
}

// Hevy exports local wall times without a zone. Keep their calendar dates unchanged.
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function hevyTime(value: string, row: number) {
    const match = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4}), (\d{1,2}):(\d{2})$/.exec(value);
    const invalid = () => new Error(t("Check the Hevy date and time on row {0}.", row + 2));
    if (!match) throw invalid();
    const [, day, name, year, hour, minute] = match;
    const month = months.indexOf(name);
    const stamp = new Date(Date.UTC(+year, month, +day, +hour, +minute));
    if (month < 0 || +year < 1970 || stamp.getUTCMonth() !== month || stamp.getUTCDate() !== +day ||
        +hour > 23 || +minute > 59) throw invalid();
    return { date: stamp.toISOString().slice(0, 10), minutes: stamp.getTime() / 60000 };
}

function measurements(rows: Row[], today: string): CsvImport {
    const days = new Map<string, Record<string, number>>();
    const times = new Map<string, number>();
    for (const [i, row] of rows.entries()) {
        const { date, minutes } = hevyTime(row.date, i);
        if (date > today) continue;
        const values = days.get(date) ?? {};
        for (const [key, raw] of Object.entries(row)) {
            if (!raw || !(key === "weight_kg" || key === "fat_percent" || /^[a-z_]+_cm$/.test(key))) continue;
            const value = number(raw, i);
            if (key === "fat_percent" && value > 100) throw new Error(t("Check body fat on row {0}.", i + 2));
            const id = date + key;
            if (value && minutes >= (times.get(id) ?? -1)) {
                times.set(id, minutes);
                values[key] = value;
            }
        }
        if (Object.keys(values).length) days.set(date, values);
    }
    if (!days.size) throw new Error(t("No measurements found through today."));
    const dates = [...days.keys()].sort();
    const readings: MetricReading[] = dates.map(date => ({ date, id: "BodyMeasurements", value: days.get(date)! }));
    return { kind: "measurements", dates, readings, count: days.size, skipped: 0 };
}

const timedTypes = new Map<string, ActivityType>([
    ["walking", "walking"], ["hiking", "hiking"], ["rowing machine", "rowingMachine"],
    ["swimming", "swimming"], ["running", "running"], ["cycling", "cycling"]
]);

function workouts(rows: Row[], today: string): CsvImport {
    // A Hevy export repeats the same session on every set row.
    const sessions = new Map<string, { date: string; duration: number; cardio: Map<ActivityType, number>; strength: boolean }>();
    for (const [i, row] of rows.entries()) {
        const key = JSON.stringify([row.start_time, row.end_time, row.title]);
        let session = sessions.get(key);
        if (!session) {
            const start = hevyTime(row.start_time, i);
            const end = hevyTime(row.end_time, i);
            if (start.date > today || end.minutes < start.minutes)
                throw new Error(t("Check the workout times on row {0}.", i + 2));
            session = { date: start.date, duration: end.minutes - start.minutes, cardio: new Map(), strength: false };
            sessions.set(key, session);
        }
        const type = timedTypes.get(row.exercise_title.toLowerCase());
        const seconds = row.duration_seconds ? number(row.duration_seconds, i) : 0;
        if (type && seconds) session.cardio.set(type, (session.cardio.get(type) ?? 0) + seconds / 60);
        else session.strength = true;
    }

    const days = new Map<string, { count: number; activities: ActivityLogData[] }>();
    for (const { date, duration, cardio, strength } of sessions.values()) {
        const day = days.get(date) ?? { count: 0, activities: [] };
        day.count++;
        let remaining = duration;
        for (const [type, minutes] of cardio) {
            remaining -= minutes;
            day.activities.push({ type, title: type, duration: minutes, notes: "", source: "com.hevy" });
        }
        if (strength) day.activities.push({
            type: "strengthTraining", title: "Strength Training", duration: Math.max(0, remaining), notes: "", source: "com.hevy"
        });
        days.set(date, day);
    }

    const dates = [...days.keys()].sort();
    const readings: MetricReading[] = [];
    const end = dates.at(-1)!;
    for (const d = fromDateKey(dates[0]); toDateKey(d) <= end; d.setDate(d.getDate() + 1)) {
        const date = toDateKey(d);
        const day = days.get(date);
        readings.push({ date, id: "WorkoutCount", value: day?.count ?? 0 },
            { date, id: "Activities", value: day?.activities ?? [] });
    }
    return { kind: "workouts", dates, readings, count: sessions.size, skipped: 0 };
}
