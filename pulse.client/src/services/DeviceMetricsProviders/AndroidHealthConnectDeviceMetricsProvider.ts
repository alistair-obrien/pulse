import { registerPlugin } from "@capacitor/core";
import type { DayValues } from "../../models/PeriodSummary";
import { MetricTypeIds } from "../../models/MetricRegistry";
import type { SleepLogData } from "../../models/SleepLogData";
import { getLocalDayUtcRange, periodKey, periods, toDateKey, type DateKey, type ReportPeriod } from "../../utils/DateUtils";

// Services
import type { DeviceMetricsSyncService, DeviceSyncResult } from "../DeviceMetricsSyncService";

// Controllers
import type { UserSession } from "../../UserSession";
import type { ActivityLogData } from "../../models/ActivityLogData";
import { transformHEVYActivity } from "./ActivityTransformers.ts/HEVYActivityTransformer";

interface HealthConnectPlugin {
    readReport(options: { date: DateKey; months: number; backfill?: boolean }): Promise<Record<DateKey, DayValues>>;
    isAvailable(): Promise<AvailabilityResult>;

    hasHealthConnectPermissions(): Promise<HasHealthConnectPermissionsResult>;

    requestHealthConnectPermissions(options?: { history: boolean }): Promise<{ granted: boolean }>;

    openHealthConnectSettings(): Promise<void>;

    readSteps(options: ReadStepsOptions): Promise<ReadStepsResult>;

    readSleep(options: ReadSleepOptions): Promise<ReadSleepResult>;

    readNutrition(options: ReadNutritionOptions): Promise<ReadNutritionResult>;

    readRestingHeartRate(
        options: ReadRestingHeartRateOptions
    ): Promise<ReadRestingHeartRateResult>;

    readActivities(options: ReadActivityOptions): Promise<ReadActivityResult>;
}

interface AvailabilityResult {
    available: boolean;
    reason: string;
    status: number;
}

interface HasHealthConnectPermissionsResult {
    has_permissions: boolean;
    missingDaily: string[];
    androidApi: number;
}

function readFailureCode(error: unknown): string {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code)) return code;
    return error instanceof TypeError ? "JS_TYPE_ERROR" : "NO_ERROR_CODE";
}

async function dailyPermissions() {
    try {
        return await HealthConnect.hasHealthConnectPermissions();
    } catch (error) {
        const code = readFailureCode(error);
        if (!["RemoteException", "DeadObjectException", "DISCONNECTED", "HC_REMOTE"].includes(code)) throw error;
        // Allow the service to reconnect before retrying one small request.
        await new Promise(resolve => window.setTimeout(resolve, 750));
        return HealthConnect.hasHealthConnectPermissions();
    }
}

// >>> Steps <<<

interface ReadStepsOptions {
    startUtc: Date;
    endUtc: Date;
}

interface ReadStepsResult {
    totalSteps: number;
}

// >>> Sleep <<<

interface ReadSleepOptions {
    startUtc: Date;
    endUtc: Date;
}

interface ReadSleepResult {
    sessions: SleepSession[];
}

interface SleepSession {
    startTime: string;
    endTime: string;
    title: string;
    notes: string;
    startZoneOffset: string;
    endZoneOffset: string;
}

// >>> Nutrition <<<

interface ReadNutritionOptions {
    date: DateKey;
}

interface ReadNutritionResult {
    totalCalories: number;
    totalProtein: number;
    totalCarbohydrates: number;
    totalFats: number;
    totalFiber: number;
}

// >>> Resting Heart Rate <<<

interface ReadRestingHeartRateOptions {
    startUtc: Date;
    endUtc: Date;
}

interface ReadRestingHeartRateResult {
    averageRestingHeartRate: number;
}

// >>> Activity <<<

interface ReadActivityOptions {
    date: DateKey;
    diagnostics: boolean;
}

interface ReadActivityResult {
    activities: ActivityLogData[];
    nearbyHevyDates?: DateKey[];
}

// Java Plugin HealthConnectPlugin.java
export const HealthConnect =
    registerPlugin<HealthConnectPlugin>("HealthConnect");

type HealthConnectData = Partial<{
    steps: Awaited<ReturnType<typeof HealthConnect.readSteps>>;
    restingHeartRate: Awaited<
        ReturnType<typeof HealthConnect.readRestingHeartRate>
    >;
    sleep: Awaited<ReturnType<typeof HealthConnect.readSleep>>;
    nutrition: Awaited<ReturnType<typeof HealthConnect.readNutrition>>;
    activities: ActivityLogData[];
}>;

const IMPORTERS = [
    {
        metric: MetricTypeIds.Steps,
        value: (hc: HealthConnectData) => hc.steps?.totalSteps
    },
    {
        metric: MetricTypeIds.RestingHeartRate,
        value: (hc: HealthConnectData) =>
            hc.restingHeartRate?.averageRestingHeartRate
    },
    {
        metric: MetricTypeIds.Sleep,
        value: (hc: HealthConnectData): SleepLogData[] | undefined =>
            hc.sleep?.sessions.map(session => ({
                sleepHours:
                    (new Date(session.endTime).getTime() -
                        new Date(session.startTime).getTime()) /
                    (1000 * 60 * 60),
                sleepNotes: session.notes ?? ""
            }))
    },
    {
        metric: MetricTypeIds.Nutrition_Calories,
        value: (hc: HealthConnectData) => hc.nutrition?.totalCalories
    },
    {
        metric: MetricTypeIds.Nutrition_Protein,
        value: (hc: HealthConnectData) => hc.nutrition?.totalProtein
    },
    {
        metric: MetricTypeIds.Nutrition_Carbs,
        value: (hc: HealthConnectData) =>
            hc.nutrition?.totalCarbohydrates
    },
    {
        metric: MetricTypeIds.Nutrition_Fat,
        value: (hc: HealthConnectData) => hc.nutrition?.totalFats
    },
    // TODO: Aggregate them. ie all walking should be under one activity
    {
        metric: MetricTypeIds.Activities,
        value: (hc: HealthConnectData) => hc.activities
    }
] as const;

export class HealthConnectSyncService
    implements DeviceMetricsSyncService {

    private initialization?: Promise<void>;
    private initializationError?: string;
    private _isAvailable: boolean = false;
    private readonly pendingDays = new Map<DateKey, Promise<DeviceSyncResult | undefined>>();
    private reportOwner?: UserSession["metrics"];
    private readonly reports = new Map<string, {
        loadedAt: number;
        request: Promise<Record<DateKey, DayValues>>;
    }>();

    private readonly userSession: UserSession;

    constructor(userSession: UserSession) {
        this.userSession = userSession;
    }

    initialize() {
        return this.initialization ??= this.connect().catch(error => {
            this.initialization = undefined;
            this.initializationError = readFailureCode(error);
            console.error("Health Connect initialization failed", error);
        });
    }

    private async connect() {
        this.initializationError = undefined;
        const response = await HealthConnect.isAvailable();

        if (response.available) {
            const hasPerms = await dailyPermissions();

            if (!hasPerms.has_permissions) {
                await HealthConnect.requestHealthConnectPermissions();
            }

            this._isAvailable = true;
        }
    }

    async isAvailable(): Promise<boolean> {
        await this.initialize();
        return this._isAvailable;
    }

    async configure(): Promise<void> {
        this.reports.clear();
        await HealthConnect.openHealthConnectSettings();
    }

    invalidateReports() {
        this.reports.clear();
    }

    async backfill(year: number) {
        if (!await this.isAvailable()) throw new Error("Health Connect unavailable");
        const metrics = this.userSession.metrics;
        const date = year + "-01-01";
        const { granted } = await HealthConnect.requestHealthConnectPermissions({ history: true });
        if (!granted) return { days: 0, history: false };
        const data = await HealthConnect.readReport({ date, months: 12, backfill: true });
        if (metrics !== this.userSession.metrics) throw new Error("Account changed");

        const history = { ...metrics.resolveMetric(date, "DeviceHistory") };
        const today = toDateKey(new Date());
        let days = 0;
        for (const [key, values] of Object.entries(data)) {
            if (!key.startsWith(year + "-") || key > today || !Object.keys(values).length) continue;
            // An empty workout day clears an old count without creating a new history entry.
            if (values.workouts === 0 && Object.keys(values).length === 1 && !history[key]?.workouts) continue;
            history[key] = { ...history[key], ...values };
            days++;
        }
        if (days) {
            metrics.setDeviceMetric(date, "DeviceHistory", history);
            this.reports.clear();
        }
        return { days, history: granted };
    }

    async readReport(date: DateKey, period: ReportPeriod) {
        if (!await this.isAvailable()) return {};
        if (this.reportOwner !== this.userSession.metrics) {
            this.reports.clear();
            this.reportOwner = this.userSession.metrics;
        }
        // Adjacent reports share a comparison period. Reuse both in-flight and recent reads while browsing.
        const key = period + date;
        const cached = this.reports.get(key);
        if (cached && Date.now() - cached.loadedAt < 120_000) return cached.request;

        const request = HealthConnect.readReport({ date, months: periods[period].months });
        this.reports.set(key, { loadedAt: Date.now(), request });
        try {
            return await request;
        } catch (error) {
            if (this.reports.get(key)?.request === request) this.reports.delete(key);
            throw error;
        }
    }

    async sync(date: Date, manual = false): Promise<DeviceSyncResult | undefined> {
        const metrics = this.userSession.metrics;
        const key = toDateKey(date);
        if (!await this.isAvailable()) {
            if (this.initializationError) return { failed: [], permissionError: this.initializationError };
            return;
        }
        if (metrics !== this.userSession.metrics) return;

        // A return from another app can arrive while an older read is still running.
        const previous = this.pendingDays.get(key) ?? Promise.resolve();
        const request = previous.then(() => {
            if (metrics !== this.userSession.metrics) return;
            return this.readDay(date, metrics, manual && import.meta.env.VITE_ENVIRONMENT === "development");
        }).catch(error => {
            console.error("Device sync failed", error);
            return undefined;
        });
        this.pendingDays.set(key, request);
        const result = await request;
        if (this.pendingDays.get(key) === request) this.pendingDays.delete(key);
        return result;
    }

    private async readDay(date: Date, metrics: UserSession["metrics"], diagnostics: boolean): Promise<DeviceSyncResult | undefined> {
        const dateRange = getLocalDayUtcRange(date);
        const dateKey = toDateKey(date);
        // On Android 13 and earlier this also establishes the shared service connection.
        let permissions: HasHealthConnectPermissionsResult;
        try {
            permissions = await dailyPermissions();
        } catch (error) {
            return { failed: [], permissionError: readFailureCode(error) };
        }
        if (metrics !== this.userSession.metrics) return;

        const read = <T>(name: string, request: () => Promise<T>) =>
            permissions.missingDaily.includes(name) ? Promise.reject({ code: "ACCESS_DENIED" }) : request();
        // A denied or failed read should leave just that metric's cache untouched.
        const [steps, restingHeartRate, sleep, nutrition, activities] = await Promise.allSettled([
            read("steps", () => HealthConnect.readSteps(dateRange)),
            read("resting heart rate", () => HealthConnect.readRestingHeartRate(dateRange)),
            read("sleep", () => HealthConnect.readSleep(dateRange)),
            read("nutrition", () => HealthConnect.readNutrition({ date: dateKey })),
            read("exercise", () => HealthConnect.readActivities({ date: dateKey, diagnostics }))
        ]);
        if (metrics !== this.userSession.metrics) return;

        const healthData: HealthConnectData = {
            steps: steps.status === "fulfilled" ? steps.value : undefined,
            restingHeartRate: restingHeartRate.status === "fulfilled" ? restingHeartRate.value : undefined,
            sleep: sleep.status === "fulfilled" ? sleep.value : undefined,
            nutrition: nutrition.status === "fulfilled" ? nutrition.value : undefined,
            activities: activities.status === "fulfilled" ? this.aggregateActivities(activities.value.activities) : undefined
        };
        for (const { metric, value } of IMPORTERS) {
            const data = value(healthData);
            if (data !== undefined) metrics.setDeviceMetric(dateKey, metric, data);
        }
        const year = periodKey(date, "year");
        const history = metrics.resolveMetric(year, "DeviceHistory");
        let day = history[dateKey];
        // Count sessions before Hevy exercises are split or grouped for display.
        if (activities.status === "fulfilled") {
            const count = activities.value.activities.length;
            if (count !== (day?.workouts ?? 0)) day = { ...day, workouts: count };
        }
        // Moving the last meal leaves no report bucket to replace today's backfill.
        if (healthData.nutrition && dateKey === toDateKey(new Date()) && day?.calories != null) {
            const { calories, protein, carbs, fat, ...other } = day;
            day = other;
        }
        if (day !== history[dateKey]) {
            metrics.setDeviceMetric(year, "DeviceHistory", { ...history, [dateKey]: day });
        }
        for (const period of ["month", "quarter", "year"] as const) {
            this.reports.delete(period + periodKey(date, period));
        }

        const result: DeviceSyncResult = { failed: [] };
        const reads = { steps, "resting heart rate": restingHeartRate, sleep, nutrition, exercise: activities };
        for (const [name, read] of Object.entries(reads)) {
            if (read.status !== "rejected") continue;
            const code = readFailureCode(read.reason);
            result.failed.push({
                name, code: diagnostics ? code : undefined,
                reason: code === "ACCESS_DENIED" ? "access" : code === "RATE_LIMITED" ? "limit" :
                    code === "SYNC_IN_PROGRESS" ? "busy" : "unknown"
            });
        }
        if (diagnostics && result.failed.length) result.permissions = permissions;
        if (diagnostics && activities.status === "fulfilled") {
            const sessions = activities.value.activities;
            result.activity = {
                sessions: sessions.length,
                hevy: sessions.filter(session => session.source === "com.hevy").length,
                nearbyHevyDates: activities.value.nearbyHevyDates ?? []
            };
        }
        return result;
    }

    private aggregateActivities(
        activities: ActivityLogData[]
    ): ActivityLogData[] {

        const aggregated = new Map<string, ActivityLogData>();

        for (const activity of activities) {

            let transformed:ActivityLogData[] = [activity]

            if (activity.source == "com.hevy")
                transformed = transformHEVYActivity(activity);

            for (const result of transformed) {
                const existing = aggregated.get(result.type);

                if (existing) {
                    existing.duration += result.duration;
                } else {
                    aggregated.set(result.type, {
                        ...result
                    });
                }
            }
        }

        return Array.from(aggregated.values());
    }
}
