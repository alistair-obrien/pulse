import type { DayValues } from "../models/PeriodSummary";
import type { DateKey, ReportPeriod } from "../utils/DateUtils";

export interface DeviceSyncResult {
    failed: { name: string; reason: "access" | "limit" | "busy" | "unknown"; code?: string }[];
    permissions?: { missingDaily: string[]; androidApi: number };
    permissionError?: string;
    activity?: {
        sessions: number;
        hevy: number;
        nearbyHevyDates: DateKey[];
    };
}

export interface DeviceMetricsSyncService {
    
    initialize(): void;
    isAvailable(): Promise<boolean>;
    sync(date: Date, manual?: boolean): Promise<DeviceSyncResult | void>;
    invalidateReports?(): void;
    backfill?(year: number): Promise<{ days: number; history: boolean }>;
    readReport?(date: DateKey, period: ReportPeriod): Promise<Record<DateKey, DayValues>>;
    configure(): void;
}
