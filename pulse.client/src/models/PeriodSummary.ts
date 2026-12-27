import type { MetricsRepository } from "../repositories/MetricsRepository";
import { fromDateKey, toDateKey, periods, previousPeriod, type ReportPeriod, type DateKey } from "../utils/DateUtils";
import type { MetricTypes } from "./MetricRegistry";
import type { SnapshotData } from "./SnapshotData";

export interface Moment extends SnapshotData {
    date: DateKey;
    reflection: string;
}

const reportStats = ["height", "weight", "bodyFat", "visceralFat", "calories", "protein",
    "carbs", "fat", "sleep", "steps", "distance", "workouts"] as const;
export type StatId = typeof reportStats[number];

export type ReportStats = Partial<Record<StatId, {
    value: number;
    change?: number;
    goal?: number;
}>>;

export type DayValues = Partial<Record<StatId, number>>;
export type BodyReadings = Partial<Record<"height" | "weight" | "bodyFat", { date: DateKey; value: number }>>;
export type ReportInput = "height" | "weight" | "bodyFat" | "visceralFat" | "distance" | "calorieGoal" | "proteinGoal";

export interface ReportReflection {
    text: string;
    intention: string;
    inputs?: Partial<Record<ReportInput, number>>;
}

export interface PeriodSummary {
    period: ReportPeriod;
    reflections: { date: DateKey; text: string }[];
    date: DateKey;
    moments: Moment[];
    steps: number;
    values: DayValues;
    previous: DayValues;
    previousInputs?: ReportReflection["inputs"];
    offline: boolean;
    healthUnavailable?: boolean;
    readings: BodyReadings;
}

export function buildSummary(date: DateKey, period: ReportPeriod, metrics: MetricsRepository,
    cloud?: Record<DateKey, Partial<MetricTypes>>, offline = false,
    device?: Record<DateKey, DayValues>): PeriodSummary {
    const reflections: PeriodSummary["reflections"] = [];
    const { months, reflection } = periods[period];
    const end = fromDateKey(date);
    end.setMonth(end.getMonth() + months);
    const next = toDateKey(end);
    const moments: Moment[] = [];
    const today = toDateKey(new Date());
    const readings: BodyReadings = {};
    for (const [day, values] of Object.entries(device ?? {})) {
        if (day > today || day >= next) continue;
        for (const id of ["height", "weight", "bodyFat"] as const) {
            const value = values[id];
            if (value && (!readings[id] || day > readings[id].date)) readings[id] = { date: day, value };
        }
    }
    const previousDate = previousPeriod(date, period);
    const previousInputs = metrics.resolveMetric(previousDate, reflection).inputs;
    // Avoid probing three local stores for every empty day across two years.
    const recorded = metrics.getRecordedDates();
    for (const key of Object.keys(cloud ?? {})) recorded.add(key);
    for (const key of Object.keys(device ?? {})) recorded.add(key);
    const dates = [...recorded].filter(key => key >= previousDate && key < next && key <= today).sort();
    let steps = 0;

    function summarize(first: DateKey) {
        const until = first === date ? next : date;
        let photoMonth = -1;
        const values: DayValues = {};
        const counts: DayValues = {};

        function add(id: StatId, value?: number) {
            if (value == null || !Number.isFinite(value) || value < 0) return;
            values[id] = (values[id] ?? 0) + value;
            counts[id] = (counts[id] ?? 0) + 1;
        }

        for (const key of dates) {
            if (key < first || key >= until) continue;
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
                const day = fromDateKey(key);
                if (period !== "month" && day.getDate() === 1) {
                    const text = reflectionText(read("MonthlyReflection"));
                    if (text) reflections.push({ date: key, text });
                }
                if (period === "month" || day.getMonth() !== photoMonth) {
                    for (const snapshot of read("Snapshots")) {
                        if (!snapshot.imageUrl) continue;
                        moments.push({ date: key, imageUrl: snapshot.imageUrl, reflection: read("Reflection") });
                        photoMonth = day.getMonth();
                        if (period !== "month") break;
                    }
                }
            }
        }

        if (first === date) steps = values.steps ?? 0;
        for (const id of Object.keys(counts) as StatId[]) {
            if (id !== "workouts") values[id] = values[id]! / counts[id]!;
        }
        return values;
    }

    const previous = summarize(previousDate);
    const values = summarize(date);
    return { date, period, reflections, moments, steps, values, previous, previousInputs, offline, readings };
}

export function reportValues(summary: PeriodSummary, reflection: ReportReflection): ReportStats {
    const report: ReportStats = {};
    const inputs = reflection.inputs;
    const previous = { ...summary.previous, ...summary.previousInputs };
    const values = { ...summary.values, ...inputs };
    values.height ??= summary.readings.height?.value ?? previous.height;
    for (const id of reportStats) {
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
            change: prior == null || (id === "height" && !inputs?.height && !summary.values.height)
                ? undefined : (rounded - Math.round(prior * scale)) / scale
        };
    }
    return report;
}

export function reflectionText(reflection: ReportReflection, includeIntention = true) {
    const intention = includeIntention && reflection.intention.trim();
    return [reflection.text.trim(), intention && `Next cycle changes\n${intention}`]
        .filter(Boolean).join("\n\n");
}
