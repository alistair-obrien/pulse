import type { MetricTypeId, MetricTypes } from "../../models/MetricRegistry";
import type { DateKey } from "../../utils/DateUtils";
import { DataStore } from "../DataStore";

type Source = "device" | "cloud" | "import";
export type MetricReading = {
    date: DateKey;
    id: MetricTypeId;
    value: MetricTypes[MetricTypeId];
};

type Entry = MetricReading & { source: Source };

const storeName = "metrics";
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
    return database ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("pulse-metrics", 1);
        request.onupgradeneeded = () => request.result.createObjectStore(storeName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
            database = undefined;
            reject(request.error);
        };
    });
}

// One row per metric keeps a steps update from rewriting a day's photos.
export class MetricCache extends DataStore {
    private hevyImported = false;
    get hevyOnly() { return this.hevyImported; }
    private ready?: Promise<IDBDatabase>;
    private readonly days = new Map<DateKey, Map<string, Entry["value"]>>();
    private readonly loaded = new Map<DateKey, DateKey>();

    private async open() {
        return this.ready ??= this.migrate().catch(error => {
            this.ready = undefined;
            throw error;
        });
    }

    private async migrate() {
        const db = await openDatabase();
        const preference = db.transaction(storeName).objectStore(storeName).get([this.storagePrefix, "hevyOnly"]);
        this.hevyImported = await new Promise<boolean>((resolve, reject) => {
            preference.onsuccess = () => resolve(preference.result === true);
            preference.onerror = () => reject(preference.error);
        });
        const originals = new Map<string, string>();
        const entries: Entry[] = [];
        for (const key of Object.keys(localStorage)) {
            if (!key.startsWith(this.storagePrefix)) continue;
            const match = /^(device|cloud):(\d{4}-\d{2}-\d{2})$/.exec(key.slice(this.storagePrefix.length));
            if (!match) continue;
            const json = localStorage.getItem(key);
            if (!json) continue;
            let records;
            try {
                records = JSON.parse(json);
            } catch {
                continue;
            }
            if (!records || typeof records !== "object" || Array.isArray(records)) continue;
            const ids = Object.keys(records) as MetricTypeId[];
            if (ids.some(id => records[id]?.metricData === undefined)) continue;
            for (const id of ids) {
                entries.push({ source: match[1] as Source, date: match[2], id, value: records[id].metricData });
            }
            originals.set(key, json);
        }
        if (entries.length) {
            await this.write(db, entries, { durability: "strict" });
            // Only retire unchanged originals after the entire transaction has committed.
            for (const [key, json] of originals)
                if (localStorage.getItem(key) === json) localStorage.removeItem(key);
        }
        return db;
    }

    private write(db: IDBDatabase, entries: Entry[], options?: IDBTransactionOptions) {
        const hevy = entries.some(entry => entry.source === "import" && entry.id === "WorkoutCount");
        return new Promise<void>((resolve, reject) => {
            const transaction = db.transaction(storeName, "readwrite", options);
            const store = transaction.objectStore(storeName);
            transaction.oncomplete = () => {
                if (hevy) this.hevyImported = true;
                resolve();
            };
            transaction.onabort = () => reject(transaction.error);
            try {
                if (hevy) store.put(true, [this.storagePrefix, "hevyOnly"]);
                for (const entry of entries)
                    store.put(entry, [this.storagePrefix, entry.date, entry.id, entry.source]);
            } catch (error) {
                transaction.abort();
                reject(error);
            }
        });
    }

    private remember(entries: Entry[]) {
        for (const { source, date, id, value } of entries) {
            let day = this.days.get(date);
            if (!day) this.days.set(date, day = new Map());
            day.set(source + ":" + id, value);
        }
    }

    async load(first: DateKey, last: DateKey = first) {
        const loadedThrough = this.loaded.get(first);
        if (loadedThrough && loadedThrough >= last) return;
        const db = await this.open();
        const range = IDBKeyRange.bound([this.storagePrefix, first], [this.storagePrefix, last, []]);
        return new Promise<void>((resolve, reject) => {
            const request = db.transaction(storeName).objectStore(storeName).getAll(range);
            request.onsuccess = () => {
                this.remember(request.result);
                this.loaded.set(first, last);
                for (const { date } of request.result)
                    if (!this.loaded.has(date)) this.loaded.set(date, date);
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    }

    *getRecordedDates() {
        for (const [date, entries] of this.days) {
            // The yearly backfill lives under January 1, which may have no readings of its own.
            if (entries.size === 1 && entries.has("device:DeviceHistory")) continue;
            yield date;
        }
    }

    get<K extends MetricTypeId>(source: Source, date: DateKey, id: K) {
        return this.days.get(date)?.get(source + ":" + id) as MetricTypes[K] | undefined;
    }

    async save(entries: Entry[]) {
        if (!entries.length) return;
        await this.write(await this.open(), entries);
        this.remember(entries);
    }
}
