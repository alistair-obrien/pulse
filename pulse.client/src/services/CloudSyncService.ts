import { MetricTypeIdsArray, type MetricTypeId } from "../models/MetricRegistry";
import type { ReportReflection } from "../models/PeriodSummary";

import * as DateUtils from "../utils/DateUtils";

// Controllers
import type { AuthService } from "./AuthService";
import type { API } from "../api/API";
import type { UserSession } from "../UserSession";

const dailyMetrics = MetricTypeIdsArray.filter(id =>
    !["MonthlyReflection", "QuarterlyReflection", "YearlyReflection", "MonthlyReport", "Report",
        "DeviceHistory", "AverageSleep", "WorkoutCount"].includes(id));

export class CloudSyncService {

    private readonly userSession:UserSession;
    private readonly authService:AuthService;
    private readonly api:API;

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
        const cloud = await this.api.getReport(date, period);
        if (!cloud) throw new Error("Report not available");
        const id = DateUtils.periods[period].reflection;
        for (const key of [DateUtils.previousPeriod(date, period), date]) {
            const reflection = cloud[key]?.[id];
            if (reflection) metrics.setCloudMetric(key, id, reflection);
        }
        return cloud;
    }

    async saveReport(date: DateUtils.DateKey, period: DateUtils.ReportPeriod, reflection: ReportReflection) {
        if (!this.isAvailable()) return;
        const metrics = this.userSession.metrics;
        const id = DateUtils.periods[period].reflection;
        const saved = await this.api.setMetric(date, id, reflection);
        if (!saved) throw new Error("Reflection was not saved");
        metrics.markReportSaved(date, id, reflection);
    }

    async sync(date: Date): Promise<boolean> {
        const dateKey = DateUtils.toDateKey(date);

        try {
            await this.uploadMetrics(dateKey);
            this.userSession.metrics.clearPendingChanges(dateKey, dailyMetrics);
            await this.downloadMetrics(dateKey);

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

    private async downloadMetrics(dateKey: DateUtils.DateKey) {
        const allMetrics = await this.api.getMetrics(dateKey);

        if (!allMetrics) return;

        for (const id of dailyMetrics) {
            const value = allMetrics[id];

            if (value !== undefined) {
                this.userSession.metrics.setCloudMetric(dateKey, id, value);
            }
        }
    }

    async uploadMetrics(dateKey: DateUtils.DateKey, ids: readonly MetricTypeId[] = dailyMetrics) {
        await Promise.all(
            ids.map(async id => {
                const value = this.userSession.metrics.getMetricToUpload(dateKey, id);

                if (value !== undefined) {
                    await this.api.setMetric(dateKey, id, value);
                }
            })
        );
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
