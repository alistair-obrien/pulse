import type { DayValues } from "../models/PeriodSummary";
import type { DateKey, ReportPeriod } from "../utils/DateUtils";

export interface DeviceMetricsSyncService {
    
    initialize(): void;
    isAvailable(): Promise<boolean>;
    sync(date: Date): void;
    backfill?(year: number): Promise<{ days: number; history: boolean }>;
    readReport?(date: DateKey, period: ReportPeriod): Promise<Record<DateKey, DayValues>>;
    configure(): void;
}