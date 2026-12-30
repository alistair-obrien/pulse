import type { MetricsRepository } from "../repositories/MetricsRepository";
import { fromDateKey, toDateKey, periods, previousPeriod, type ReportPeriod, type DateKey } from "../utils/DateUtils";
import type { MetricTypes } from "./MetricRegistry";
import type { SnapshotData } from "./SnapshotData";

export interface Moment extends SnapshotData {
    date: DateKey;
}

const reportStats = ["height", "weight", "bodyFat", "visceralFat", "calories", "protein",
    "carbs", "fat", "sleep", "restingHeartRate", "steps", "distance", "workouts"] as const;
export type StatId = typeof reportStats[number];

export type ReportStats = Partial<Record<StatId, {
    value: number;
    change?: number;
    goal?: number;
}>>;

export type DayValues = Partial<Record<StatId, number>>;
export type BodyReadings = Partial<Record<"height" | "weight" | "bodyFat", { date: DateKey; value: number; source?: "Hevy" }>>;
export type ReportInput = "height" | "weight" | "bodyFat" | "visceralFat" | "distance" | "calorieGoal" | "proteinGoal";

export interface ReportReflection {
    text: string;
    intention: string;
    momentDates?: DateKey[];
    inputs?: Partial<Record<ReportInput, number>>;
}

export interface ReflectionEntry {
    date: DateKey;
    text: string;
    imageUrl?: string;
}

export interface PeriodSummary {
    period: ReportPeriod;
    reflections: ReflectionEntry[];
    months: { date: DateKey; values: DayValues }[];
    distance: number;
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
    for (const [key, values] of Object.entries(device ?? {})) {
        // Empty workout days override stale entries already in recorded, but require no other lookups.
        if (values.workouts === 0 && Object.keys(values).length === 1) continue;
        recorded.add(key);
    }
    const dates = [...recorded].filter(key => key >= previousDate && key < next && key <= today).sort();
    const trend: PeriodSummary["months"] = [];
    const first = fromDateKey(date);
    for (let i = 0; i < months; i++) {
        const key = toDateKey(new Date(first.getFullYear(), first.getMonth() + i, 1));
        trend.push({ date: key, values: {} });
        if (period === "quarter" || (period === "year" && i % 3 === 0)) {
            const entry = read(key, period === "year" ? "QuarterlyReflection" : "MonthlyReflection");
            reflections.push({ date: key, text: reflectionText(entry) });
        }
    }

    function read<K extends keyof MetricTypes>(key: DateKey, id: K): MetricTypes[K] {
        return metrics.getLocalMetric(key, id) ?? cloud?.[key]?.[id] ?? metrics.resolveMetric(key, id);
    }

    // Accumulate from logged days, so short and partially logged months have the right weight.
    let steps = 0;
    let distance = 0;
    function summarize(start: DateKey, current: boolean) {
        const values: DayValues = {};
        const counts: DayValues = {};
        const base = fromDateKey(start);
        const points = current ? trend.map(month => month.values) : trend.map((): DayValues => ({}));
        const monthCounts = trend.map((): DayValues => ({}));
        let photoMonth = -1;

        for (const key of dates) {
            if ((key >= date) !== current) continue;
            const health = device?.[key];
            const day = fromDateKey(key);
            const index = day.getMonth() - base.getMonth();
            const point = points[index];

            function add(id: StatId, value?: number) {
                if (value == null || !Number.isFinite(value) || value < 0) return;
                values[id] = (values[id] ?? 0) + value;
                counts[id] = (counts[id] ?? 0) + 1;
                point[id] = (point[id] ?? 0) + value;
                const logged = monthCounts[index];
                logged[id] = (logged[id] ?? 0) + 1;
            }

            const body = metrics.getLocalMetric(key, "BodyMeasurements");
            const weight = body?.weight_kg ?? health?.weight ?? read(key, "Weight");
            if (weight > 0) {
                point.weight = weight;
                if (current && body?.weight_kg && key >= (readings.weight?.date ?? ""))
                    readings.weight = { date: key, value: weight, source: "Hevy" };
                else if (current && readings.weight && key > readings.weight.date) delete readings.weight;
            }
            if (health?.height) point.height = health.height;
            const bodyFat = body?.fat_percent ?? health?.bodyFat;
            if (bodyFat) {
                point.bodyFat = bodyFat;
                if (current && body?.fat_percent && key >= (readings.bodyFat?.date ?? ""))
                    readings.bodyFat = { date: key, value: bodyFat, source: "Hevy" };
            }

            // Daily metrics use zero for missing data. Health Connect can report an explicit zero.
            add("steps", health?.steps ?? (read(key, "Steps") || undefined));
            add("distance", health?.distance);
            add("restingHeartRate", health?.restingHeartRate ?? (read(key, "RestingHeartRate") || undefined));
            const sessions = metrics.getLocalMetric(key, "WorkoutCount") ?? health?.workouts;
            if (sessions != null) add("workouts", sessions);
            else {
                const activities = read(key, "Activities");
                const count = metrics.hevyOnly ? activities.filter(item => item.source === "com.hevy").length : activities.length;
                add("workouts", count || undefined);
            }
            add("sleep", health?.sleep ?? (read(key, "Sleep").reduce((total, log) => total + log.sleepHours, 0) || undefined));
            add("calories", health?.calories ?? (read(key, "Nutrition_Calories") || undefined));
            add("protein", health?.protein ?? (read(key, "Nutrition_Protein") || undefined));
            add("carbs", health?.carbs ?? (read(key, "Nutrition_Carbs") || undefined));
            add("fat", health?.fat ?? (read(key, "Nutrition_Fat") || undefined));

            if (!current || (period !== "month" && index === photoMonth)) continue;
            const text = period === "month" ? read(key, "Reflection") : "";
            const photos = read(key, "Snapshots").filter(photo => photo.imageUrl);
            if (period === "month" && (text.trim() || photos.length))
                reflections.push({ date: key, text, imageUrl: photos[0]?.imageUrl });
            for (const { imageUrl } of photos) {
                moments.push({ date: key, imageUrl });
                if (period !== "month") {
                    const entry = reflections[period === "year" ? Math.floor(index / 3) : index];
                    entry.imageUrl ??= imageUrl;
                    photoMonth = index;
                    break;
                }
            }
        }

        function average(result: DayValues, logged: DayValues) {
            for (const id of Object.keys(logged) as StatId[]) {
                if (id !== "workouts") result[id] = result[id]! / logged[id]!;
            }
        }

        let manualDistance = false;
        points.forEach((point, i) => {
            const key = toDateKey(new Date(base.getFullYear(), base.getMonth() + i, 1));
            if (key > today) return;
            const inputs = period === "month" ? undefined : read(key, "MonthlyReflection").inputs;
            if (inputs?.distance != null) {
                // Prefer an edited monthly average. Do not infer a measured distance total from it.
                const end = new Date(base.getFullYear(), base.getMonth() + i + 1, 0);
                const days = toDateKey(end) > today ? fromDateKey(today).getDate() : end.getDate();
                counts.distance = (counts.distance ?? 0) - (monthCounts[i].distance ?? 0) + days;
                values.distance = (values.distance ?? 0) - (point.distance ?? 0) + inputs.distance * days;
                monthCounts[i].distance = days;
                point.distance = inputs.distance * days;
                manualDistance = true;
            }
            average(point, monthCounts[i]);
            for (const id of ["weight", "bodyFat", "visceralFat", "height"] as const) {
                if (inputs?.[id] != null) {
                    point[id] = inputs[id];
                    if (current && id !== "visceralFat" && (readings[id]?.date ?? "").slice(0, 7) <= key.slice(0, 7))
                        delete readings[id];
                }
                if (point[id] != null) values[id] = point[id];
            }
        });
        if (current) {
            steps = values.steps ?? 0;
            if (!manualDistance) distance = values.distance ?? 0;
        }
        average(values, counts);
        return values;
    }

    const previous = summarize(previousDate, false);
    const values = summarize(date, true);
    return { date, period, reflections, moments, months: trend, steps, distance, values, previous, previousInputs, offline, readings };
}

export function roundedStat(id: StatId, value: number) {
    const scale = id === "sleep" ? 60 : id === "distance" ? 100 :
        ["height", "weight", "bodyFat", "visceralFat"].includes(id) ? 10 : 1;
    return Math.round(value * scale) / scale;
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
        const rounded = roundedStat(id, value);
        report[id] = {
            value: rounded,
            goal: goal == null ? undefined : Math.round(goal),
            change: prior == null || (id === "height" && !inputs?.height && !summary.values.height)
                ? undefined : roundedStat(id, rounded - roundedStat(id, prior))
        };
    }
    return report;
}

export function reflectionText(reflection: ReportReflection, includeIntention = true) {
    const intention = includeIntention && reflection.intention.trim();
    return [reflection.text.trim(), intention && `Next cycle changes\n${intention}`]
        .filter(Boolean).join("\n\n");
}
