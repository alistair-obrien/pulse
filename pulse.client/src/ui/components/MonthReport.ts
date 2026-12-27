import type { BodyReadings, MonthInput, MonthlyReflection, MonthlyReport, MonthlyStatId } from "../../models/Month";
import { fromDateKey } from "../../utils/DateUtils";
import { CardHeader, CardHeaderModel } from "./CardHeader";
import { Component, ComponentModel } from "./Component";
import { ICONS } from "./ICONS";

interface Stat {
    id: MonthlyStatId;
    label: string;
    unit: string;
    edit?: MonthInput;
    decimals?: number;
}

export const reportSections: { title: string; emoji: string; iconClass: string; stats: Stat[] }[] = [
    { title: "Body stats", emoji: "📊", iconClass: ICONS.Body, stats: [
        { id: "height", label: "Height", unit: "cm", edit: "height", decimals: 1 },
        { id: "weight", label: "Weight", unit: "kg", edit: "weight", decimals: 1 },
        { id: "bodyFat", label: "Body fat", unit: "%", edit: "bodyFat", decimals: 1 },
        { id: "visceralFat", label: "Visceral fat index", unit: "", edit: "visceralFat", decimals: 1 }
    ] },
    { title: "Nutrition", emoji: "🍳", iconClass: ICONS.Nutrition, stats: [
        { id: "calories", label: "Avg. calories", unit: "kcal", edit: "calorieGoal" },
        { id: "protein", label: "Avg. protein", unit: "g", edit: "proteinGoal" },
        { id: "carbs", label: "Avg. carbs", unit: "g" },
        { id: "fat", label: "Avg. fat", unit: "g" }
    ] },
    { title: "Sleep", emoji: "😴", iconClass: ICONS.Sleep, stats: [
        { id: "sleep", label: "Avg. sleep", unit: "" }
    ] },
    { title: "Cardio", emoji: "🫀", iconClass: ICONS.Steps, stats: [
        { id: "steps", label: "Avg. daily steps", unit: "" },
        { id: "distance", label: "Avg. daily distance", unit: "km", edit: "distance", decimals: 2 }
    ] },
    { title: "Training", emoji: "💪", iconClass: ICONS.Activity, stats: [
        { id: "workouts", label: "Total workouts", unit: "" }
    ] }
];

export function formatStat(stat: Stat, value: number) {
    if (stat.id === "sleep") {
        const minutes = Math.round(value * 60);
        return Math.floor(minutes / 60) + "h " + minutes % 60 + "m";
    }
    const number = value.toLocaleString(undefined, { maximumFractionDigits: stat.decimals ?? 0 });
    return number + (stat.unit === "%" ? "%" : stat.unit ? " " + stat.unit : "");
}

function formatChange(stat: Stat, change: number) {
    if (change === 0) return "No change";
    const value = formatStat(stat, Math.abs(change)).replace(/^0h /, "");
    return (change > 0 ? "↑ " : "↓ ") + (stat.id === "bodyFat" ? value.replace("%", " pp") : value);
}

export function formatMonthlyReport(report: MonthlyReport, reflection: MonthlyReflection) {
    const sections: string[] = [];
    for (const section of reportSections) {
        const lines: string[] = [];
        for (const stat of section.stats) {
            const entry = report[stat.id];
            if (!entry) continue;
            const detail = entry.goal != null ? formatStat(stat, entry.goal) + " goal" :
                entry.change ? formatChange(stat, entry.change) : "";
            lines.push(stat.label + ": " + formatStat(stat, entry.value) + (detail ? " (" + detail + ")" : ""));
        }
        if (lines.length) sections.push(section.emoji + " " + section.title + "\n" + lines.join("\n"));
    }
    if (reflection.text.trim()) sections.push("📝 Reflections\n" + reflection.text.trim());
    if (reflection.intention.trim()) sections.push("📈 Next cycle changes\n" + reflection.intention.trim());
    return sections.join("\n\n");
}

export class MonthReportModel extends ComponentModel<MonthReport> {
    readonly component = MonthReport;
    readonly report: MonthlyReport;
    readonly inputs?: MonthlyReflection["inputs"];
    readonly totalSteps?: number;
    readonly healthUnavailable?: boolean;
    readonly readings?: BodyReadings;
    readonly onEdit?: (key: MonthInput, label: string, unit: string) => void;

    constructor(args: {
        report: MonthlyReport;
        inputs?: MonthlyReflection["inputs"];
        totalSteps?: number;
        healthUnavailable?: boolean;
        readings?: BodyReadings;
        onEdit?: (key: MonthInput, label: string, unit: string) => void;
    }) {
        super();
        this.report = args.report;
        this.inputs = args.inputs;
        this.totalSteps = args.totalSteps;
        this.healthUnavailable = args.healthUnavailable;
        this.readings = args.readings;
        this.onEdit = args.onEdit;
    }
}

export class MonthReport extends Component<MonthReportModel> {
    protected render() {
        const { report, onEdit, inputs, totalSteps } = this.model;
        this.root.className = "month-report";
        this.root.replaceChildren();
        if (onEdit) {
            const note = document.createElement("p");
            note.className = "report-note";
            note.textContent = (this.model.healthUnavailable ? "Some Health Connect data couldn’t load. " : "") +
                "Latest measurements and averages for days with logged data.";
            this.root.append(note);
        }
        for (const section of reportSections) {
            const stats = section.stats.filter(stat => onEdit || report[stat.id]);
            if (!stats.length) continue;
            const group = document.createElement("section");
            const header = new CardHeader();
            header.update(new CardHeaderModel(section));
            group.append(header.root);
            for (const stat of stats) {
                const entry = report[stat.id];
                const edit = stat.edit;
                const row = document.createElement(edit && onEdit ? "button" : "div");
                row.className = "report-row";
                const label = document.createElement("span");
                label.textContent = stat.label;
                if (edit === "height" || edit === "weight" || edit === "bodyFat") {
                    const reading = this.model.readings?.[edit];
                    if (reading && !inputs?.[edit]) {
                        const source = document.createElement("small");
                        const date = fromDateKey(reading.date).toLocaleDateString("en-GB", {
                            day: "numeric", month: "short", year: "numeric"
                        });
                        source.textContent = entry ? "Health Connect · " + date :
                            "Last " + formatStat(stat, reading.value) + " · " + date;
                        label.append(source);
                    }
                }
                const value = document.createElement("strong");
                value.textContent = entry ? formatStat(stat, entry.value) : "—";
                const detail = document.createElement("small");
                const goal = edit === "calorieGoal" || edit === "proteinGoal";
                const target = entry?.goal ?? (goal ? inputs?.[edit] : undefined);
                if (entry?.change != null) detail.textContent = formatChange(stat, entry.change);
                if (goal && (onEdit || target != null)) {
                    if (detail.textContent) detail.append(document.createElement("br"));
                    detail.append(target != null ? "Goal " + formatStat(stat, target) : "Set goal");
                } else if (!entry && edit && onEdit) detail.textContent = "Add";
                if (edit && onEdit) {
                    const name = goal ? (edit === "calorieGoal" ? "Calorie goal" : "Protein goal") : stat.label;
                    const pencil = document.createElement("i");
                    pencil.className = ICONS.EditTextField;
                    detail.append(pencil);
                    row.onclick = () => onEdit(edit, name, stat.unit);
                }
                row.append(label, value, detail);
                group.append(row);
                if (stat.id === "steps" && totalSteps) {
                    const total = document.createElement("small");
                    total.textContent = totalSteps.toLocaleString() + " total steps";
                    group.append(total);
                }
            }
            this.root.append(group);
        }
    }
}
