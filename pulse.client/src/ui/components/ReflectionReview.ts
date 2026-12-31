import { locale, t } from "../../utils/Language";
import type { ReflectionEntry } from "../../models/PeriodSummary";
import { fromDateKey, toDateKey, type DateKey, type ReportPeriod } from "../../utils/DateUtils";
import { ActionButton, ActionButtonModel } from "./ActionButton";
import { Component, ComponentModel } from "./Component";
import { ICONS } from "./ICONS";
import { SnapshotImage, SnapshotImageModel } from "./SnapshotImage";

export function entryDate(date: DateKey, period: ReportPeriod) {
    const day = fromDateKey(date);
    if (period === "year") {
        const short = (d: Date) => d.toLocaleDateString(locale, { month: "short" });
        return short(day) + " – " + short(new Date(day.getFullYear(), day.getMonth() + 2, 1));
    }
    return day.toLocaleDateString(locale, period === "month" ? { day: "numeric", month: "short" } : { month: "long" });
}

export class ReflectionReviewModel extends ComponentModel<ReflectionReview> {
    readonly component = ReflectionReview;

    readonly period: ReportPeriod;
    readonly entries: ReflectionEntry[];
    readonly onOpen: (date: DateKey) => void;

    constructor(args: { period: ReportPeriod; entries: ReflectionEntry[]; onOpen: (date: DateKey) => void }) {
        super();
        this.period = args.period;
        this.entries = args.entries;
        this.onOpen = args.onOpen;
    }
}

export class ReflectionReview extends Component<ReflectionReviewModel> {
    protected render() {
        const { entries, period, onOpen } = this.model;
        this.root.className = "reflection-review";
        this.root.replaceChildren();
        if (!entries.length) {
            this.root.textContent = t("Choose the days you want to remember this month.");
            return;
        }
        const chapters = period === "year";
        const list = document.createElement("div");
        list.className = chapters ? "chapters" : "review-entries";
        const note = document.createElement("p");
        const open = new ActionButton();
        const today = toDateKey(new Date());
        const select = (index: number) => {
            const entry = entries[index];
            Array.from(list.children).forEach((child, i) => child.setAttribute("aria-pressed", String(i === index)));
            note.textContent = entry.text || t("No reflection yet.");
            open.update(new ActionButtonModel({
                labelStr: t("Open quarter {0}", index + 1), iconClass: ICONS.SettingsNext, onClick: () => onOpen(entry.date)
            }));
        };
        entries.forEach((entry, index) => {
            const button = document.createElement("button");
            if (entry.imageUrl) {
                const photo = new SnapshotImage();
                photo.image.loading = "lazy";
                photo.update(new SnapshotImageModel({ imageUrl: entry.imageUrl }));
                button.append(photo.root);
            } else {
                const placeholder = document.createElement("i");
                placeholder.className = ICONS.Reflection;
                button.append(placeholder);
            }
            const label = document.createElement("strong");
            label.textContent = entryDate(entry.date, period);
            button.disabled = entry.date > today;
            if (chapters) {
                label.textContent = "Q" + (index + 1) + " · " + label.textContent;
                button.append(label);
                button.onclick = () => select(index);
            } else {
                const text = document.createElement("span");
                text.append(label, entry.text || (period === "month" ? t("View snapshots") : t("No reflection yet.")));
                const arrow = document.createElement("i");
                arrow.className = ICONS.SettingsNext;
                button.append(text, arrow);
                button.onclick = () => onOpen(entry.date);
            }
            list.append(button);
        });
        this.root.append(list);
        if (chapters) {
            const available = entries.filter(entry => entry.date <= today);
            const last = available.filter(entry => entry.text).at(-1) ?? available.at(-1);
            if (last) {
                select(entries.indexOf(last));
                this.root.append(note, open.root);
            }
        }
    }
}
