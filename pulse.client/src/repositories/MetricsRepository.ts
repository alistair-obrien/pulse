import { MetricRecordStore } from "./MetricsRepository/MetricRecordStore";
import {
    metricsRegistry,
    type MetricTypeId,
    type MetricTypes
} from "../models/MetricRegistry";
import { MetricCache, type MetricReading } from "./MetricsRepository/MetricCache";
import { fromDateKey, periods, previousPeriod, toDateKey, type DateKey, type Period } from "../utils/DateUtils";
import type { PulseAppConfig } from "../PulseAppConfig";

export class MetricsRepository {

    private readonly storagePrefix:string; 
 
    private readonly userEditsStore:MetricRecordStore;
    private readonly cache: MetricCache;
    get hevyOnly() { return this.cache.hevyOnly; }

    constructor(appConfig:PulseAppConfig, prefix:string) {
        this.storagePrefix = `pulse_${appConfig.environment}:${prefix}`

        const today = new Date();
        const oneWeekAgo = new Date(today);
        oneWeekAgo.setDate(today.getDate() - 7);

        this.userEditsStore = new MetricRecordStore(`${this.storagePrefix}:user:`);
        this.cache = new MetricCache(this.storagePrefix + ":");
        this.userEditsStore.Preload(oneWeekAgo, today);
    }

    async load(date: DateKey, period: Period = "day") {
        if (period === "day") return this.cache.load(date);
        const first = previousPeriod(date, period);
        const end = fromDateKey(date);
        end.setMonth(end.getMonth() + periods[period].months, 0);
        await this.cache.load(first, toDateKey(end));
        await this.cache.load(first.slice(0, 4) + "-01-01");
    }

    getRecordedDates(): Set<DateKey> {
        const dates = new Set<DateKey>(this.cache.getRecordedDates());
        const prefix = this.storagePrefix + ":";
        for (const key of Object.keys(localStorage)) {
            if (!key.startsWith(prefix)) continue;
            const match = /^user:(\d{4}-\d{2}-\d{2})$/.exec(key.slice(prefix.length));
            if (match) dates.add(match[1]);
        }
        return dates;
    }

    resolveMetric<K extends MetricTypeId>(
        date: DateKey,
        id: K
    ): MetricTypes[K] {
        const defaultValue = metricsRegistry[id].defaultValue as MetricTypes[K];
        const value = this.getLocalMetric(date, id) ?? this.cache.get("cloud", date, id);
        if (this.hevyOnly && id === "Activities" && Array.isArray(value))
            return sanitizeMetric(value.filter(activity => "source" in activity && activity.source === "com.hevy"), defaultValue);
        return sanitizeMetric(value, defaultValue);
    }

    resolveMetrics<const T extends readonly MetricTypeId[]>(
        date: DateKey,
        ...ids: T
    ): {
        [K in T[number]]: MetricTypes[K];
    } {
        const result = {} as {
            [K in T[number]]: MetricTypes[K];
        };

        for (const id of ids as readonly T[number][]) {
            result[id] = this.resolveMetric(date, id);
        }

        return result;
    }

    setUserEditMetric<K extends MetricTypeId>(
        date: DateKey,
        id: K,
        value: MetricTypes[K]
    ) {
        this.userEditsStore.Set(date, id, value);
    }

    getLocalMetric<K extends MetricTypeId>(date: DateKey, id: K): MetricTypes[K] | undefined {
        return this.getMetricToUpload(date, id) ?? this.cache.get("import", date, id);
    }

    getMetricToUpload<K extends MetricTypeId>(
        date: DateKey,
        id: K
    ): MetricTypes[K] | undefined {
        const edit = this.userEditsStore.Get(date, id);
        if (edit) return edit.metricData;
        // An empty Health Connect day returns four zeroes. Keep imported totals local
        // and don't upload those empty readings over an imported day.
        if (this.cache.get("import", date, id) !== undefined &&
            (!id.startsWith("Nutrition_") || !this.cache.get("device", date, "Nutrition_Calories")))
            return undefined;
        return this.cache.get("device", date, id);
    }

    setCloudMetric<K extends MetricTypeId>(
        date: DateKey,
        id: K,
        value: MetricTypes[K]
    ) {
        return this.cache.save([{ source: "cloud", date, id, value }]);
    }

    setDeviceMetric<K extends MetricTypeId>(
        date: DateKey,
        id: K,
        value: MetricTypes[K]
    ) {
        return this.cache.save([{ source: "device", date, id, value }]);
    }

    saveDeviceReadings(readings: MetricReading[]) {
        return this.cache.save(readings.map(reading => ({ ...reading, source: "device" })));
    }

    saveImportedReadings(readings: MetricReading[]) {
        return this.cache.save(readings.map(reading => ({ ...reading, source: "import" })));
    }

    saveCloudMetrics(date: DateKey, values: Partial<MetricTypes>, ids: readonly MetricTypeId[]) {
        return this.cache.save(ids.filter(id => values[id] !== undefined)
            .map(id => ({ source: "cloud", date, id, value: values[id]! })));
    }

    clearPendingChanges(date: DateKey, ids: readonly MetricTypeId[]) {
        this.userEditsStore.Clear(date, ids);
    }

    async markReportSaved(date: DateKey, id: "MonthlyReflection" | "QuarterlyReflection" | "YearlyReflection",
        value: MetricTypes["MonthlyReflection"]) {
        await this.setCloudMetric(date, id, value);
        if (this.getMetricToUpload(date, id) === value)
            this.userEditsStore.Remove(date, id);
    }
}

function sanitizeMetric<T>(value: unknown, defaultValue: T): T {
    if (value == null)
        return defaultValue;

    if (Array.isArray(defaultValue))
        return Array.isArray(value) ? value as T : defaultValue;

    if (typeof defaultValue === "object")
        return typeof value === "object" && value !== null
            ? value as T
            : defaultValue;

    return typeof value === typeof defaultValue
        ? value as T
        : defaultValue;
}
