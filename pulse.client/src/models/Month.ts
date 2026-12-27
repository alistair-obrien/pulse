import type { MetricsRepository } from "../repositories/MetricsRepository";
import { fromDateKey, toDateKey, type DateKey } from "../utils/DateUtils";
import type { MetricTypes } from "./MetricRegistry";
import type { SnapshotData } from "./SnapshotData";

export interface Moment extends SnapshotData {
    date: DateKey;
    reflection: string;
}

export interface Month {
    date: DateKey;
    moments: Moment[];
    steps: number;
    averageSleep: number;
    workouts: number;
    nextMonth: string;
    offline: boolean;
}

export function buildMonth(date: DateKey, metrics: MetricsRepository,
    cloud?: Record<DateKey, Partial<MetricTypes>>, offline = false): Month {
    const day = fromDateKey(date);
    const month = day.getMonth();
    const moments: Moment[] = [];
    let steps = 0;
    let hours = 0;
    let nights = 0;
    let workouts = 0;

    while (day.getMonth() === month) {
        const key = toDateKey(day);
        function read<K extends keyof MetricTypes>(id: K): MetricTypes[K] {
            return metrics.getMetricToUpload(key, id) ?? cloud?.[key]?.[id] ?? metrics.resolveMetric(key, id);
        }

        steps += read("Steps");
        workouts += read("Activities").length;
        const sleep = read("Sleep").reduce((total, log) => total + log.sleepHours, 0);
        if (sleep > 0) {
            hours += sleep;
            nights++;
        }

        for (const snapshot of read("Snapshots")) {
            if (snapshot.imageUrl) moments.push({
                date: key, imageUrl: snapshot.imageUrl, reflection: read("Reflection")
            });
        }
        day.setDate(day.getDate() + 1);
    }
    return {
        date, moments, steps, workouts, offline,
        averageSleep: nights ? Math.round(hours * 60 / nights) / 60 : 0,
        nextMonth: day.toLocaleDateString("en-GB", { month: "long" })
    };
}

export function monthlyText(month: Month, reflection: MetricTypes["MonthlyReflection"]) {
    const intention = reflection.intention.trim();
    return [reflection.text.trim(), intention && `Into ${month.nextMonth}\n${intention}`]
        .filter(Boolean).join("\n\n");
}
