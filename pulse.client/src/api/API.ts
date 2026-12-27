import { JourneyStep } from "../models/JourneyStep";
import type { MetricTypeId, MetricTypes } from "../models/MetricRegistry";
import type { UserData } from "../repositories/UserDataRepository/UserData";
import type { GoogleCredential } from "../services/AuthProviders/Google/GoogleAuthCredential";
import type { DateKey, Period, ReportPeriod } from "../utils/DateUtils";
import type { APIClient } from "./APIClient";

export class API {
    
    private apiClient!: APIClient;

    attachClient(apiClient:APIClient) {
        this.apiClient = apiClient;
    }

    // >>> METRICS <<<
    // Single metric
    async getMetric<K extends MetricTypeId>(
        dateKey: DateKey,
        metricTypeId: K
    ): Promise<MetricTypes[K] | null> {
        return this.apiClient.get(`/api/metrics/${dateKey}/${metricTypeId}`);
    }

    // Get all metrics for day
    async  getMetrics(
        dateKey: DateKey
    ): Promise<Partial<MetricTypes> | null> {
        return this.apiClient.get(`/api/metrics/${dateKey}`);
    }

    async getReport(dateKey: DateKey, period: ReportPeriod) {
        return this.apiClient.get<Record<DateKey, Partial<MetricTypes>>>(`/api/metrics/${period}/${dateKey}`);
    }

    // Set single metric
    async setMetric<K extends MetricTypeId>(
        dateKey: DateKey,
        metricTypeId: K,
        value: MetricTypes[K]
    ): Promise<boolean> {
        return this.apiClient.put(`/api/metrics/${dateKey}/${metricTypeId}`, {
            metricData: value
        });
    }

    // Set all input metrics for day
    async setMetrics(
        dateKey: DateKey,
        value: Partial<MetricTypes>
    ): Promise<boolean> {
        return this.apiClient.put(`/api/metrics/${dateKey}`, value);
    }

    // >>> AUTH <<<
    async register(request: EmailRegisterRequest): Promise<void> {
        return this.apiClient.post("/register", request, false);
    }

    async emailLogin(request: EmailLoginRequest): Promise<LoginResponse> {
        return this.apiClient.post("/login", request, false);
    }

    async googleLogin(googleCredential: GoogleCredential): Promise<LoginResponse> {
        return this.apiClient.post("/api/auth/google", googleCredential, false);
    }

    async refresh(request: RefreshRequest): Promise<LoginResponse> {
        return this.apiClient.post("/api/auth/refresh", request);
    }

    // >>> JOURNEY <<<
    async getJourneySteps(
        page: number, date: DateKey, period: Period = "day"
    ): Promise<GetJourneyStepsResponse | null> {
        const result = await this.apiClient.get<GetJourneyStepsResponse>(
            `/api/journeysteps/${page}?date=${date}&period=${period}`
        );

        if (!result)
            return null;

        return {
            page: result.page,
            pages: result.pages,
            journeySteps: result.journeySteps.map(x => JourneyStep.fromJson(x))
        };
    }

    async getJourneyStep(date: DateKey, period: Period = "day"): Promise<GetJourneyStepResponse | null> {
        const result = await this.apiClient.get<GetJourneyStepResponse>(
            `/api/journeysteps/${date}?period=${period}`
        );

        if (!result)
            return null;

        return { journeyStep: JourneyStep.fromJson(result.journeyStep) };
    }

    async likeJourneyStep(journeyStepId:number): Promise<{ liked: boolean }> {
        return this.apiClient.put(`/api/journeysteps/${journeyStepId}/like`); 
    }

    async deleteJournalStep(dateKey: DateKey, period: Period = "day"): Promise<boolean> {
        return this.apiClient.del(`/api/journeysteps/${dateKey}?period=${period}`)
    }

    async putReportJourneyStep(dateKey: DateKey, period: ReportPeriod, entry: Pick<MetricTypes, "Reflection" | "Snapshots"> &
        Partial<Pick<MetricTypes, "Steps" | "Report">>) {
        return this.apiClient.put(`/api/journeysteps/${dateKey}/${period}ly`, entry);
    }

    async putJournalStep(dateKey: DateKey, metricTypeIds: MetricTypeId[], statsOnly: boolean): Promise<boolean> {
        const result = await this.apiClient.put(`/api/journeysteps/${dateKey}/shared`, { metricTypeIds, statsOnly });
        return result != null;
    }

    // >>> USER DATA <<<
    async getUserData(): Promise<UserData | null> {
        return this.apiClient.get("/api/userdata");
    }

    async setUserData(userData: UserData): Promise<boolean> {
        return this.apiClient.put("/api/userdata", userData);
    }
}

export interface RefreshRequest {
    refreshToken: string;
}

export interface GetJourneyStepsResponse {
    page: number;
    pages: number;
    journeySteps: JourneyStep[];
}

export interface GetJourneyStepResponse {
    journeyStep: JourneyStep;
}

export interface EmailRegisterRequest {
    email: string;
    password: string;
}

export interface EmailLoginRequest {
    email: string;
    password: string;
}

export interface LoginResponse {
    accessToken: string;
    expiryInSeconds: number;
    refreshToken: string;
    userId: string;
}
