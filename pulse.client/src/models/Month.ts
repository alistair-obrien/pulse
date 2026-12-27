import type { MetricsRepository } from "../repositories/MetricsRepository";
import { fromDateKey, toDateKey, type DateKey } from "../utils/DateUtils";
import type { MetricTypes } from "./MetricRegistry";
import type { SnapshotData } from "./SnapshotData";

export interface Moment extends SnapshotData {
    date: DateKey;
    reflection: string;
}

const monthlyStats = ["height", "weight", "bodyFat", "visceralFat", "calories", "protein",
    "carbs", "fat", "sleep", "steps", "distance", "workouts"] as const;
export type MonthlyStatId = typeof monthlyStats[number];

export type MonthlyReport = Partial<Record<MonthlyStatId, {
    value: number;
    change?: number;
    goal?: number;
}>>;

export type MonthValues = Partial<Record<MonthlyStatId, number>>;
export type BodyReadings = Partial<Record<"height" | "weight" | "bodyFat", { date: DateKey; value: number }>>;
export type MonthInput = "height" | "weight" | "bodyFat" | "visceralFat" | "distance" | "calorieGoal" | "proteinGoal";

export interface MonthlyReflection {
    text: string;
    intention: string;
    inputs?: Partial<Record<MonthInput, number>>;
}

export interface Month {
    date: DateKey;
    moments: Moment[];
    steps: number;
    values: MonthValues;
    previous: MonthValues;
    previousInputs?: MonthlyReflection["inputs"];
    offline: boolean;
    healthUnavailable?: boolean;
    readings: BodyReadings;
}

export function previousMonth(date: DateKey) {
    const first = fromDateKey(date);
    first.setMonth(first.getMonth() - 1);
    return toDateKey(first);
}

export function buildMonth(date: DateKey, metrics: MetricsRepository,
    cloud?: Record<DateKey, Partial<MetricTypes>>, offline = false,
    device?: Record<DateKey, MonthValues>): Month {
    const moments: Moment[] = [];
    const today = toDateKey(new Date());
    const readings: BodyReadings = {};
    for (const [day, values] of Object.entries(device ?? {})) {
        if (day > today || day.slice(0, 7) > date.slice(0, 7)) continue;
        for (const id of ["height", "weight", "bodyFat"] as const) {
            const value = values[id];
            if (value && (!readings[id] || day > readings[id].date)) readings[id] = { date: day, value };
        }
    }
    const previousDate = previousMonth(date);
    const previousInputs = metrics.resolveMetric(previousDate, "MonthlyReflection").inputs;
    let steps = 0;

    function summarize(first: DateKey) {
        const day = fromDateKey(first);
        const month = day.getMonth();
        const values: MonthValues = {};
        const counts: MonthValues = {};

        function add(id: MonthlyStatId, value?: number) {
            if (value == null || !Number.isFinite(value) || value < 0) return;
            values[id] = (values[id] ?? 0) + value;
            counts[id] = (counts[id] ?? 0) + 1;
        }

        while (day.getMonth() === month) {
            const key = toDateKey(day);
            if (key > today) break;
            function read<K extends keyof MetricTypes>(id: K): MetricTypes[K] {
                return metrics.getMetricToUpload(key, id) ?? cloud?.[key]?.[id] ?? metrics.resolveMetric(key, id);
            }

            const health = device?.[key];
            const weight = health?.weight ?? read("Weight");
            if (weight > 0) {
                values.weight = weight;
                if (first === date && readings.weight && key > readings.weight.date) delete readings.weight;
            }
            if (health?.height) values.height = health.height;
            if (health?.bodyFat) values.bodyFat = health.bodyFat;

            // Daily metrics use zero for missing data. Health Connect can report an explicit zero.
            add("steps", health?.steps ?? (read("Steps") || undefined));
            add("distance", health?.distance);
            add("workouts", health?.workouts ?? (read("Activities").length || undefined));
            add("sleep", health?.sleep ?? (read("Sleep").reduce((total, log) => total + log.sleepHours, 0) || undefined));
            add("calories", health?.calories ?? (read("Nutrition_Calories") || undefined));
            add("protein", health?.protein ?? (read("Nutrition_Protein") || undefined));
            add("carbs", health?.carbs ?? (read("Nutrition_Carbs") || undefined));
            add("fat", health?.fat ?? (read("Nutrition_Fat") || undefined));

            if (first === date) {
                for (const snapshot of read("Snapshots")) {
                    if (snapshot.imageUrl) moments.push({
                        date: key, imageUrl: snapshot.imageUrl, reflection: read("Reflection")
                    });
                }
            }
            day.setDate(day.getDate() + 1);
        }

        if (first === date) steps = values.steps ?? 0;
        for (const id of Object.keys(counts) as MonthlyStatId[]) {
            if (id !== "workouts") values[id] = values[id]! / counts[id]!;
        }
        return values;
    }

    const previous = summarize(previousDate);
    const values = summarize(date);
    return { date, moments, steps, values, previous, previousInputs, offline, readings };
}

export function monthlyReport(month: Month, reflection: MonthlyReflection): MonthlyReport {
    const report: MonthlyReport = {};
    const inputs = reflection.inputs;
    const previous = { ...month.previous, ...month.previousInputs };
    const values = { ...month.values, ...inputs };
    values.height ??= month.readings.height?.value ?? previous.height;
    for (const id of monthlyStats) {
        const value = values[id];
        if (value == null) continue;
        const prior = previous[id];
        const goal = id === "calories" ? inputs?.calorieGoal : id === "protein" ? inputs?.proteinGoal : undefined;
        // Share only the precision shown in the report, including whole minutes of sleep.
        const scale = id === "sleep" ? 60 : id === "distance" ? 100 :
            ["height", "weight", "bodyFat", "visceralFat"].includes(id) ? 10 : 1;
        const rounded = Math.round(value * scale);
        report[id] = {
            value: rounded / scale,
            goal: goal == null ? undefined : Math.round(goal),
            change: prior == null || (id === "height" && !inputs?.height && !month.values.height)
                ? undefined : (rounded - Math.round(prior * scale)) / scale
        };
    }
    return report;
}

export function monthlyText(reflection: MonthlyReflection, includeIntention = true) {
    const intention = includeIntention && reflection.intention.trim();
    return [reflection.text.trim(), intention && `Next cycle changes\n${intention}`]
        .filter(Boolean).join("\n\n");
}
