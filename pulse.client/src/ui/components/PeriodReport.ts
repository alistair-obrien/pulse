import { locale, t } from "../../utils/Language";
import type { ReportInput, ReportReflection, ReportStats, StatId } from "../../models/PeriodSummary";
import { CardHeader, CardHeaderModel } from "./CardHeader";
import { Component, ComponentModel } from "./Component";
import { ICONS } from "./ICONS";

export interface Stat {
    id: StatId;
    label: string;
    unit: string;
    edit?: ReportInput;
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
    { title: "Recovery", emoji: "❤️", iconClass: ICONS.Recovery, stats: [
        { id: "restingHeartRate", label: "Resting HR", unit: "bpm" }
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
        const hours = Math.floor(minutes / 60);
        return (hours ? hours.toLocaleString(locale) + t("h") + " " : "") +
            (minutes % 60).toLocaleString(locale) + t("m");
    }
    const number = value.toLocaleString(locale, { maximumFractionDigits: stat.decimals ?? 0 });
    return number + (stat.unit === "%" ? "%" : stat.unit ? " " + stat.unit : "");
}

export function formatChange(stat: Stat, change: number) {
    if (change === 0) return t("No change");
    const value = formatStat(stat, Math.abs(change));
    return (change > 0 ? "↑ " : "↓ ") + (stat.id === "bodyFat" ? value.replace("%", " pp") : value);
}

export function formatReport(report: ReportStats, reflection: ReportReflection) {
    const sections: string[] = [];
    for (const section of reportSections) {
        const lines: string[] = [];
        for (const stat of section.stats) {
            const entry = report[stat.id];
            if (!entry) continue;
            const detail = entry.goal != null ? t("Goal") + " " + formatStat(stat, entry.goal) :
                entry.change ? formatChange(stat, entry.change) : "";
            lines.push(t(stat.label) + ": " + formatStat(stat, entry.value) + (detail ? " (" + detail + ")" : ""));
        }
        if (lines.length) sections.push(section.emoji + " " + t(section.title) + "\n" + lines.join("\n"));
    }
    if (reflection.text.trim()) sections.push("📝 " + t("Reflections") + "\n" + reflection.text.trim());
    if (reflection.intention.trim()) sections.push("📈 " + t("Next cycle changes") + "\n" + reflection.intention.trim());
    return sections.join("\n\n");
}

export class PeriodReportModel extends ComponentModel<PeriodReport> {
    readonly component = PeriodReport;
    readonly report: ReportStats;

    constructor(args: { report: ReportStats }) {
        super();
        this.report = args.report;
    }
}

// Journey contains only the stats explicitly selected for publishing.
export class PeriodReport extends Component<PeriodReportModel> {
    protected render() {
        const { report } = this.model;
        this.root.className = "month-report";
        this.root.replaceChildren();
        for (const section of reportSections) {
            const stats = section.stats.filter(stat => report[stat.id]);
            if (!stats.length) continue;
            const group = document.createElement("section");
            const header = new CardHeader();
            header.update(new CardHeaderModel({ ...section, title: t(section.title) }));
            group.append(header.root);
            for (const stat of stats) {
                const entry = report[stat.id]!;
                const row = document.createElement("div");
                row.className = "report-row";
                const label = document.createElement("span");
                label.textContent = t(stat.label);
                const value = document.createElement("strong");
                value.textContent = formatStat(stat, entry.value);
                const detail = document.createElement("small");
                if (entry.change != null) detail.textContent = formatChange(stat, entry.change);
                if (entry.goal != null) {
                    if (detail.textContent) detail.append(document.createElement("br"));
                    detail.append(t("Goal") + " " + formatStat(stat, entry.goal));
                }
                row.append(label, value, detail);
                group.append(row);
            }
            this.root.append(group);
        }
    }
}
