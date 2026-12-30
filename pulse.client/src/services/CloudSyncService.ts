import { MetricTypeIdsArray, type MetricTypeId, type MetricTypes } from "../models/MetricRegistry";
import type { ReportReflection } from "../models/PeriodSummary";

import * as DateUtils from "../utils/DateUtils";

// Controllers
import type { AuthService } from "./AuthService";
import type { API } from "../api/API";
import type { UserSession } from "../UserSession";

const dailyMetrics = MetricTypeIdsArray.filter(id =>
    !["MonthlyReflection", "QuarterlyReflection", "YearlyReflection", "MonthlyReport", "Report",
        "DeviceHistory", "AverageSleep", "WorkoutCount", "BodyMeasurements"].includes(id));

export class CloudSyncService {

    private readonly userSession:UserSession;
    private readonly authService:AuthService;
    private readonly api:API;
    private readonly reportTimers = new Map<string, number>();
    private readonly reportSaves = new Map<string, Promise<void>>();

    constructor(userSession:UserSession, authService:AuthService, api:API) {
        this.userSession = userSession;
        this.authService = authService;
        this.api = api;
    }

    isAvailable() {
        return this.authService.isLoggedIn();
    }

    async loadReport(date: DateUtils.DateKey, period: DateUtils.ReportPeriod) {
        const metrics = this.userSession.metrics;
        if (!this.isAvailable()) return undefined;
        const id = DateUtils.periods[period].reflection;
        const keys = [DateUtils.previousPeriod(date, period), date];
        const before = keys.map(key => metrics.resolveMetric(key, id));
        const cloud = await this.api.getReport(date, period);
        if (!cloud) throw new Error("Report not available");
        for (const [index, key] of keys.entries()) {
            const reflection = cloud[key]?.[id];
            if (reflection && !metrics.getMetricToUpload(key, id) && before[index] === metrics.resolveMetric(key, id))
                await metrics.setCloudMetric(key, id, reflection);
        }
        if (metrics === this.userSession.metrics && metrics.getMetricToUpload(date, id))
            this.scheduleReportSave(date, period);
        return cloud;
    }

    scheduleReportSave(date: DateUtils.DateKey, period: DateUtils.ReportPeriod) {
        if (!this.isAvailable()) return;
        const metrics = this.userSession.metrics;
        const key = period + date;
        window.clearTimeout(this.reportTimers.get(key));
        this.reportTimers.set(key, window.setTimeout(() => {
            this.reportTimers.delete(key);
            if (metrics !== this.userSession.metrics) return;
            const draft = metrics.getMetricToUpload(date, DateUtils.periods[period].reflection);
            if (draft) void this.saveReport(date, period, draft).catch(() => {
                // The local edit stays pending and is retried when this report reopens.
                console.warn("Report sync pending");
            });
        }, 700));
    }

    async saveReport(date: DateUtils.DateKey, period: DateUtils.ReportPeriod, reflection: ReportReflection) {
        if (!this.isAvailable()) return;
        const metrics = this.userSession.metrics;
        const id = DateUtils.periods[period].reflection;
        const key = period + date;
        window.clearTimeout(this.reportTimers.get(key));
        this.reportTimers.delete(key);
        // Publishing and typing can overlap. Finish writes for the same draft in order.
        const previous = this.reportSaves.get(key);
        const save = async () => {
            if (previous) await previous.catch(() => {});
            if (metrics !== this.userSession.metrics || !this.isAvailable()) throw new Error("Session changed");
            const saved = await this.api.setMetric(date, id, reflection);
            if (!saved) throw new Error("Reflection was not saved");
            await metrics.markReportSaved(date, id, reflection);
        };
        const request = save();
        this.reportSaves.set(key, request);
        try {
            await request;
        } finally {
            if (this.reportSaves.get(key) === request) this.reportSaves.delete(key);
        }
    }

    async sync(date: Date): Promise<boolean> {
        const dateKey = DateUtils.toDateKey(date);
        const metrics = this.userSession.metrics;

        try {
            const uploaded = await this.uploadMetrics(dateKey);
            if (metrics !== this.userSession.metrics) return false;
            const values = await this.api.getMetrics(dateKey);
            if (metrics !== this.userSession.metrics) return false;
            // The API omits empty values and returns 404 for an empty day.
            await metrics.saveCloudMetrics(dateKey, { ...uploaded, ...values }, dailyMetrics);
            if (metrics !== this.userSession.metrics) return false;
            metrics.clearPendingChanges(dateKey, dailyMetrics.filter(id =>
                uploaded[id] !== undefined && metrics.getMetricToUpload(dateKey, id) === uploaded[id]));

            await this.uploadUserData();
            this.userSession.userData.clearPendingChanges();
            await this.downloadUserData();

            // await this.uploadJourneyStep(dateKey);
            // this.userSession.journey.clearPendingChanges();
            // await this.downloadJourneyStep(dateKey);

            return true;
        } catch (e) {
            console.log("Cloud sync failed", e);
            return false;
        }
    }

    async uploadMetrics(dateKey: DateUtils.DateKey, ids: readonly MetricTypeId[] = dailyMetrics) {
        const metrics = this.userSession.metrics;
        await metrics.load(dateKey);
        if (metrics !== this.userSession.metrics) throw new Error("Session changed");
        const uploaded: Partial<MetricTypes> = {};
        await Promise.all(
            ids.map(async <K extends MetricTypeId>(id: K) => {
                const value = metrics.getMetricToUpload(dateKey, id);

                if (value !== undefined) {
                    const saved = await this.api.setMetric(dateKey, id, value);
                    if (!saved) throw new Error("Metric was not saved");
                    uploaded[id] = value;
                }
            })
        );
        return uploaded;
    }

    private async uploadUserData() {
        await this.api.setUserData(
            this.userSession.userData.getUserDataToUpload()
        );
    }

    private async downloadUserData() {
        const userData = await this.api.getUserData();
        if (userData) {
            this.userSession.userData.setUserData(userData);
        }
    }

    // private async uploadJourneyStep(dateKey: DateUtils.DateKey) {

    //     const record =
    //         this.userSession.journey.getPendingRecord(
    //             DateUtils.fromDateKey(dateKey)
    //         );

    //     if (!record)
    //         return;

    //     await this.api.putJourneyStep(
    //         dateKey,
    //         record
    //     );
    // }

    // private async downloadJourneyStep(dateKey: DateUtils.DateKey) {

    //     const record =
    //         await this.api.getJourneyStep(
    //             dateKey
    //         );

    //     if (!record)
    //         return;

    //     this.userSession.journey.setCloud(
    //         record
    //     );
    // }
}
