import type { MonthValues } from "../models/Month";
import type { DateKey } from "../utils/DateUtils";

export interface DeviceMetricsSyncService {
    
    initialize(): void;
    isAvailable(): Promise<boolean>;
    sync(date: Date): void;
    readMonth?(date: DateKey): Promise<Record<DateKey, MonthValues>>;
    configure(): void;
}