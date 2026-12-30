import { registerPlugin } from "@capacitor/core";
import type { DayValues } from "../../models/PeriodSummary";
import { MetricTypeIds } from "../../models/MetricRegistry";
import type { MetricReading } from "../../repositories/MetricsRepository/MetricCache";
import type { SleepLogData } from "../../models/SleepLogData";
import { getLocalDayUtcRange, periodKey, periods, toDateKey, type DateKey, type ReportPeriod } from "../../utils/DateUtils";

// Services
import type { BackfillDetails, DeviceMetricsSyncService, DeviceSyncResult } from "../DeviceMetricsSyncService";

// Controllers
import type { UserSession } from "../../UserSession";
import type { ActivityLogData } from "../../models/ActivityLogData";
import { transformHEVYActivity } from "./ActivityTransformers.ts/HEVYActivityTransformer";

interface HealthConnectPlugin {
    readReport(options: { date: DateKey; months: number; hevyOnly: boolean; backfill: true; diagnostics: boolean }): Promise<{
        days: Record<DateKey, DayValues>;
        details?: Omit<BackfillDetails, "calorieDays">;
    }>;
    readReport(options: { date: DateKey; months: number; hevyOnly: boolean }): Promise<Record<DateKey, DayValues>>;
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
    if (error instanceof DOMException && error.name === "QuotaExceededError") return "LOCAL_STORAGE_FULL";
    if (error instanceof SyntaxError) return "INVALID_JSON";
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code)) return code;
    return error instanceof TypeError ? "JS_TYPE_ERROR" : "NO_ERROR_CODE";
}

// Pulse's own spacing for automatic refreshes. Health Connect controls its quota separately.
const AUTO_REFRESH_MS = 30_000;
const SERVICE_BACKOFF_MS = 60_000;
const QUOTA_BACKOFF_MS = 5 * 60_000;

async function dailyPermissions() {
    try {
        return await HealthConnect.hasHealthConnectPermissions();
    } catch (error) {
        const code = readFailureCode(error);
        // The standalone app also reports service errors as generic RemoteExceptions.
        if (!["DeadObjectException", "DISCONNECTED", "HC_REMOTE"].includes(code)) throw error;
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
    hevyOnly: boolean;
}

interface ReadActivityResult {
    activities: ActivityLogData[];
}

// Java Plugin HealthConnectPlugin.java
export const HealthConnect =
    registerPlugin<HealthConnectPlugin>("HealthConnect");

type HealthConnectData = Partial<{
    steps: Awaited<ReturnType<typeof HealthConnect.readSteps>>;
    restingHeartRate: Awaited<
        ReturnType<typeof HealthConnect.readRestingHeartRate>
    >;
    sleep: SleepLogData[];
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
        value: (hc: HealthConnectData) => hc.sleep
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
    private unavailableReason?: string;
    private _isAvailable: boolean = false;
    private initialPermissions?: HasHealthConnectPermissionsResult;
    private autoPausedUntil = 0;
    private readonly refreshedDays = new Map<DateKey, number>();
    private readonly pendingDays = new Map<DateKey, Promise<DeviceSyncResult | undefined>>();
    private cacheOwner?: UserSession["metrics"];
    private readonly reports = new Map<string, {
        loadedAt: number;
        request: Promise<Record<DateKey, DayValues>>;
    }>();

    private readonly userSession: UserSession;

    constructor(userSession: UserSession) {
        this.userSession = userSession;
    }

    private recordFailure(error: unknown) {
        const code = readFailureCode(error);
        if (code === "RATE_LIMITED") this.autoPausedUntil = Date.now() + QUOTA_BACKOFF_MS;
        else if (["RemoteException", "DeadObjectException", "DISCONNECTED", "HC_REMOTE", "BIND_FAILED"].includes(code))
            this.autoPausedUntil = Math.max(this.autoPausedUntil, Date.now() + SERVICE_BACKOFF_MS);
        return code;
    }

    private checkOwner() {
        if (this.cacheOwner === this.userSession.metrics) return;
        this.cacheOwner = this.userSession.metrics;
        this.reports.clear();
        this.refreshedDays.clear();
        this.pendingDays.clear();
    }

    initialize() {
        return this.initialization ??= this.connect().catch(error => {
            this.initialization = undefined;
            this.initializationError = this.recordFailure(error);
            console.error("Health Connect initialization failed", error);
        });
    }

    private async connect() {
        this.initializationError = undefined;
        const response = await HealthConnect.isAvailable();
        if (!response.available) {
            this.unavailableReason = response.reason === "update_required" ? "UPDATE_REQUIRED" : "UNAVAILABLE";
            this.initialization = undefined;
            return;
        }

        const hasPerms = await dailyPermissions();
        if (!hasPerms.has_permissions) {
            await HealthConnect.requestHealthConnectPermissions();
        } else {
            this.initialPermissions = hasPerms;
        }
        this._isAvailable = true;
    }

    async isAvailable(): Promise<boolean> {
        await this.initialize();
        return this._isAvailable;
    }

    async configure(): Promise<void> {
        this.initialPermissions = undefined;
        this.refreshedDays.clear();
        this.reports.clear();
        await HealthConnect.openHealthConnectSettings();
    }

    invalidateReports() {
        this.initialPermissions = undefined;
        for (const [key, report] of this.reports)
            if (Date.now() - report.loadedAt >= AUTO_REFRESH_MS) this.reports.delete(key);
    }

    async backfill(year: number) {
        if (!await this.isAvailable()) throw new Error("Health Connect unavailable");
        const metrics = this.userSession.metrics;
        const date = year + "-01-01";
        await metrics.load(date);
        const { granted } = await HealthConnect.requestHealthConnectPermissions({ history: true });
        if (!granted) return { days: 0, history: false };
        const { days: data, details } = await HealthConnect.readReport({
            date, months: 12, backfill: true, hevyOnly: metrics.hevyOnly, diagnostics: import.meta.env.VITE_ENVIRONMENT === "development"
        });
        if (metrics !== this.userSession.metrics) throw new Error("Account changed");

        const history = { ...metrics.resolveMetric(date, "DeviceHistory") };
        const today = toDateKey(new Date());
        let days = 0;
        for (const [key, values] of Object.entries(data)) {
            if (!key.startsWith(year + "-") || key > today || !Object.keys(values).length) continue;
            // An empty workout day clears an old count without creating a new history entry.
            if (values.workouts === 0 && Object.keys(values).length === 1 && !history[key]?.workouts && !history[key]?.hevyWorkouts) continue;
            history[key] = { ...history[key], ...values };
            if (metrics.hevyOnly && values.workouts != null) history[key].hevyWorkouts = values.workouts;
            days++;
        }
        if (days) {
            await metrics.setDeviceMetric(date, "DeviceHistory", history);
            this.reports.clear();
        }
        return {
            days, history: granted,
            details: details && {
                ...details, calorieDays: Object.keys(data).filter(key => data[key].calories != null).sort()
            }
        };
    }

    async readReport(date: DateKey, period: ReportPeriod) {
        const paused = Date.now() < this.autoPausedUntil;
        if (!paused && !await this.isAvailable()) return {};
        this.checkOwner();
        // Adjacent reports share a comparison period. Reuse both in-flight and recent reads while browsing.
        const hevyOnly = this.userSession.metrics.hevyOnly;
        const key = period + date + (hevyOnly ? ":hevy" : "");
        const cached = this.reports.get(key);
        if (cached && Date.now() - cached.loadedAt < 120_000) return cached.request;
        if (paused) throw new Error("Device refresh paused");

        const request = HealthConnect.readReport({ date, months: periods[period].months, hevyOnly });
        this.reports.set(key, { loadedAt: Date.now(), request });
        try {
            return await request;
        } catch (error) {
            this.recordFailure(error);
            if (this.reports.get(key)?.request === request) this.reports.delete(key);
            throw error;
        }
    }

    async sync(date: Date, manual = false): Promise<DeviceSyncResult | undefined> {
        const metrics = this.userSession.metrics;
        const key = toDateKey(date);
        this.checkOwner();
        if (!manual && Date.now() < this.autoPausedUntil) return;
        if (!await this.isAvailable()) {
            if (this.initializationError) return { failed: [], permissionError: this.initializationError };
            return { failed: [], error: { stage: "availability", code: this.unavailableReason ?? "UNAVAILABLE" } };
        }
        if (metrics !== this.userSession.metrics) return;

        // Tapping Device Sync while the selected day is loading joins that same read.
        const pending = this.pendingDays.get(key);
        if (pending) return pending;
        if (!manual && Date.now() - (this.refreshedDays.get(key) ?? 0) < AUTO_REFRESH_MS) return;
        const request = this.readDay(date, metrics, manual).catch((error): DeviceSyncResult => ({
            failed: [], error: { stage: "process", code: readFailureCode(error) }
        }));
        this.pendingDays.set(key, request);
        const result = await request;
        if (this.pendingDays.get(key) === request) {
            this.pendingDays.delete(key);
            if (result && !result.error && !result.permissionError && !result.failed.length) {
                this.refreshedDays.set(key, Date.now());
                if (manual) this.autoPausedUntil = 0;
            }
        }
        return result;
    }

    private async readDay(date: Date, metrics: UserSession["metrics"], manual: boolean): Promise<DeviceSyncResult | undefined> {
        const dateRange = getLocalDayUtcRange(date);
        const dateKey = toDateKey(date);
        const diagnostics = import.meta.env.VITE_ENVIRONMENT === "development";
        // On Android 13 and earlier this also establishes the shared service connection.
        let permissions: HasHealthConnectPermissionsResult;
        try {
            const initial = this.initialPermissions;
            this.initialPermissions = undefined;
            permissions = !manual && initial ? initial : await dailyPermissions();
        } catch (error) {
            return { failed: [], permissionError: this.recordFailure(error) };
        }
        if (metrics !== this.userSession.metrics) return;

        const read = async <T>(name: string, request: () => Promise<T>) =>
            permissions.missingDaily.includes(name) ? Promise.reject({ code: "ACCESS_DENIED" }) : request();
        // A denied or failed read should leave just that metric's cache untouched.
        const [steps, restingHeartRate, sleep, nutrition, activities] = await Promise.allSettled([
            read("steps", () => HealthConnect.readSteps(dateRange)),
            read("resting heart rate", () => HealthConnect.readRestingHeartRate(dateRange)),
            read("sleep", async () => {
                const { sessions } = await HealthConnect.readSleep(dateRange);
                return sessions.map(session => ({
                    sleepHours: (Date.parse(session.endTime) - Date.parse(session.startTime)) / 3_600_000,
                    sleepNotes: session.notes ?? ""
                }));
            }),
            read("nutrition", () => HealthConnect.readNutrition({ date: dateKey })),
            read("exercise", async () => {
                const { activities } = await HealthConnect.readActivities({ date: dateKey, hevyOnly: metrics.hevyOnly });
                return { sessions: activities, groups: this.aggregateActivities(activities) };
            })
        ]);
        if (metrics !== this.userSession.metrics) return;

        const healthData: HealthConnectData = {
            steps: steps.status === "fulfilled" ? steps.value : undefined,
            restingHeartRate: restingHeartRate.status === "fulfilled" ? restingHeartRate.value : undefined,
            sleep: sleep.status === "fulfilled" ? sleep.value : undefined,
            nutrition: nutrition.status === "fulfilled" ? nutrition.value : undefined,
            activities: activities.status === "fulfilled" ? activities.value.groups : undefined
        };
        try {
            const readings: MetricReading[] = [];
            for (const { metric, value } of IMPORTERS) {
                const data = value(healthData);
                if (data !== undefined) readings.push({ date: dateKey, id: metric, value: data });
            }
            const year = periodKey(date, "year");
            await metrics.load(year);
            if (metrics !== this.userSession.metrics) return;
            const history = metrics.resolveMetric(year, "DeviceHistory");
            let day = history[dateKey];
            // Count sessions before Hevy exercises are split or grouped for display.
            if (activities.status === "fulfilled") {
                const count = activities.value.sessions.length;
                const field = metrics.hevyOnly ? "hevyWorkouts" : "workouts";
                if (count !== (day?.[field] ?? 0)) day = { ...day, [field]: count };
            }
            // Moving the last meal leaves no report bucket to replace today's backfill.
            if (healthData.nutrition && dateKey === toDateKey(new Date()) && day?.calories != null) {
                const { calories, protein, carbs, fat, ...other } = day;
                day = other;
            }
            if (day !== history[dateKey]) {
                readings.push({ date: year, id: "DeviceHistory", value: { ...history, [dateKey]: day } });
            }
            await metrics.saveDeviceReadings(readings);
        } catch (error) {
            return { failed: [], error: { stage: "save", code: readFailureCode(error) } };
        }
        for (const period of ["month", "quarter", "year"] as const) {
            this.reports.delete(period + periodKey(date, period) + (metrics.hevyOnly ? ":hevy" : ""));
        }

        const result: DeviceSyncResult = { failed: [] };
        const reads = { steps, "resting heart rate": restingHeartRate, sleep, nutrition, exercise: activities };
        for (const [name, read] of Object.entries(reads)) {
            if (read.status !== "rejected") continue;
            const code = this.recordFailure(read.reason);
            result.failed.push({
                name, code: diagnostics ? code : undefined,
                reason: code === "ACCESS_DENIED" ? "access" : code === "RATE_LIMITED" ? "limit" :
                    code === "SYNC_IN_PROGRESS" ? "busy" : "unknown"
            });
        }
        if (diagnostics && result.failed.length) result.permissions = permissions;
        if (diagnostics && activities.status === "fulfilled") {
            const sessions = activities.value.sessions;
            result.activity = {
                sessions: sessions.length,
                hevy: sessions.filter(session => session.source === "com.hevy").length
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
