import { locale, t } from "../../utils/Language";
import "../styles/report-section.css";
import { roundedStat, type PeriodSummary, type ReportInput, type ReportReflection, type ReportStats, type StatId } from "../../models/PeriodSummary";
import { fromDateKey } from "../../utils/DateUtils";
import { Component, ComponentModel } from "./Component";
import { ICONS } from "./ICONS";
import { formatChange, formatStat, reportSections, type Stat } from "./PeriodReport";

interface Group {
    title: string;
    iconClass: string;
    className: string;
    stats: StatId[];
}

export const reportGroups: Group[] = [
    { title: "Movement & recovery", iconClass: ICONS.Steps, className: "movement",
        stats: ["steps", "distance", "workouts", "sleep", "restingHeartRate"] },
    { title: "Body stats", iconClass: ICONS.Body, className: "body",
        stats: ["weight", "bodyFat", "visceralFat", "height"] },
    { title: "Daily nutrition", iconClass: ICONS.Nutrition, className: "nutrition",
        stats: ["calories", "protein", "carbs", "fat"] }
];

const stats = reportSections.flatMap(section => section.stats);
const labels: Partial<Record<StatId, string>> = {
    steps: "Daily steps", distance: "Daily distance", sleep: "Sleep per night", workouts: "Workouts"
};

// Keep the same scale across quarters and years, expanding only to include outliers.
const trendRanges: Record<Exclude<StatId, "height">, [number, number]> = {
    steps: [0, 15000],
    distance: [0, 12],
    workouts: [0, 31],
    sleep: [4, 10],
    restingHeartRate: [40, 100],
    weight: [50, 110],
    bodyFat: [10, 40],
    visceralFat: [0, 20],
    calories: [1500, 4000],
    protein: [0, 250],
    carbs: [0, 500],
    fat: [0, 150]
};

export class ReportSectionModel extends ComponentModel<ReportSection> {
    readonly component = ReportSection;
    readonly group: Group;
    readonly summary: PeriodSummary;
    readonly report: ReportStats;
    readonly inputs?: ReportReflection["inputs"];
    readonly onEdit?: (key: ReportInput, label: string, unit: string) => void;
    readonly cursors: Map<StatId, (index?: number) => void>;

    constructor(args: {
        group: Group;
        summary: PeriodSummary;
        report: ReportStats;
        inputs?: ReportReflection["inputs"];
        onEdit?: (key: ReportInput, label: string, unit: string) => void;
        cursors: Map<StatId, (index?: number) => void>;
    }) {
        super();
        this.group = args.group;
        this.summary = args.summary;
        this.report = args.report;
        this.inputs = args.inputs;
        this.onEdit = args.onEdit;
        this.cursors = args.cursors;
    }
}

function text(tag: string, value: string, className = "") {
    const element = document.createElement(tag);
    element.textContent = value;
    element.className = className;
    return element;
}

export class ReportSection extends Component<ReportSectionModel> {
    protected render() {
        const { group, summary, report } = this.model;
        const monthly = summary.period === "month";
        this.root.className = "report-section " + summary.period + " " + group.className;
        this.root.replaceChildren();
        const months = summary.months.map(point =>
            fromDateKey(point.date).toLocaleDateString(locale, { month: "short" }));
        if (summary.period === "quarter") {
            const axis = text("div", "", "quarter-axis");
            axis.append(text("span", t("Difference")), ...months.map(month => text("span", month)));
            this.root.append(axis);
        }
        for (const id of group.stats) {
            const stat = stats.find(item => item.id === id)!;
            const label = t(labels[id] ?? stat.label.replace(/^Avg\. (.)/, (_, letter) => letter.toUpperCase()));
            if (monthly || id === "height") {
                const cell = this.value(stat, label);
                if (!monthly) cell.classList.add("height-reading");
                this.root.append(cell);
                if (monthly && id === "distance") {
                    const total = text("div", "", "month-cell");
                    total.append(text("span", t("Total steps")), text("strong", report.steps ? summary.steps.toLocaleString(locale) : "—"));
                    this.root.append(total);
                }
            } else {
                this.root.append(this.trend(stat, label, months, trendRanges[id]));
            }
        }
    }

    private value(stat: Stat, label: string, trend = false) {
        const { summary, inputs, onEdit, report } = this.model;
        const entry = report[stat.id];
        const edit = stat.edit;
        const cell = text(edit && onEdit ? "button" : "div", "", trend ? "graph-name" : "month-cell");
        const name = text("span", label);
        const goal = edit === "calorieGoal" || edit === "proteinGoal";
        if (edit && onEdit) {
            name.append(text("i", "", ICONS.EditTextField));
            const title = goal ? (edit === "calorieGoal" ? t("Calorie goal") : t("Protein goal")) : label;
            cell.onclick = () => onEdit(edit, title, stat.unit);
        }
        cell.append(name);
        if (trend && summary.period === "quarter" && stat.unit) name.append(text("small", stat.unit));
        const measure = edit === "weight" || edit === "bodyFat" || edit === "visceralFat";
        if (!trend || summary.period === "year" || (edit && !goal && inputs?.[edit] != null)) {
            const suffix = !trend ? "" : " " + t(measure ? "Latest" : stat.id === "workouts" ? "Total" : "Average");
            cell.append(text("strong", entry ? formatStat(stat, entry.value) + suffix : edit && !goal && onEdit ? t("Add") : "—"));
        }
        if (!trend && entry?.change != null) cell.append(text("small", formatChange(stat, entry.change)));
        if (goal) {
            const target = inputs?.[edit];
            cell.append(text("small", target != null ? t("Goal") + " " + formatStat(stat, target) : t("Set goal")));
        }
        if (edit === "height" || edit === "weight" || edit === "bodyFat") {
            const reading = summary.readings[edit];
            if (reading && !inputs?.[edit]) {
                const date = fromDateKey(reading.date).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
                cell.append(text("small", (entry ? reading.source ?? "Health Connect" : t("Latest") + " " + formatStat(stat, reading.value)) + " · " + date));
            }
        }
        return cell;
    }

    private trend(stat: Stat, label: string, months: string[], [floor, ceiling]: [number, number]) {
        const { summary, report, cursors } = this.model;
        const annual = summary.period === "year";
        const row = text("div", "", "graph-row");
        const left = this.value(stat, label, true);
        const values = summary.months.map(point => {
            const value = point.values[stat.id];
            return value == null ? undefined : roundedStat(stat.id, value);
        });
        const available = values.filter((value): value is number => value != null);
        const entry = report[stat.id];
        if (available.length > 1) {
            const delta = formatChange(stat, roundedStat(stat.id, available.at(-1)! - available[0]));
            const start = months[values.indexOf(available[0])];
            left.append(text("small", delta + (annual ? " " + t("Since {0}", start) : ""), "trend-change"));
        }
        if (annual && entry) {
            if (stat.id === "steps") left.append(text("small", summary.steps.toLocaleString(locale) + " " + t("Total steps")));
            if (stat.id === "distance" && summary.distance && this.model.inputs?.distance == null)
                left.append(text("small", Math.round(summary.distance).toLocaleString(locale) + " km " + t("Total")));
            if (stat.id === "workouts" && entry.change != null)
                left.append(text("small", formatChange(stat, entry.change) + " " + t("Compared with last year")));
        }

        const right = text("div", "", "graph-data");
        row.append(left, right);
        const plot = text("div", "", "mini-plot");
        const labels = text("div", "", "chart-values");
        const compact = (value: number) => formatStat({ ...stat, unit: "" }, value);
        if (!annual) {
            for (const value of values) labels.append(text("b", value == null ? "—" : compact(value)));
        }
        if (!available.length) {
            right.append(annual ? text("small", t("No monthly readings")) : labels);
            return row;
        }

        const high = Math.max(...available);
        const low = Math.min(...available);
        const bottom = Math.min(floor, low);
        const top = Math.max(ceiling, high);
        const points = values.map(value => value == null ? undefined : 10 + (top - value) * 80 / (top - bottom));
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 100 100");
        svg.setAttribute("preserveAspectRatio", "none");
        svg.setAttribute("aria-hidden", "true");
        const line = document.createElementNS(svg.namespaceURI, "path");
        let path = "";
        let area = "";
        points.forEach((y, i) => {
            if (y == null) return;
            const x = 100 * i / (points.length - 1);
            const first = points[i - 1] == null;
            path += (first ? "M" : "L") + x + " " + y;
            if (first) area += "M" + x + " 100";
            area += "L" + x + " " + y;
            if (points[i + 1] == null) area += "L" + x + " 100Z";
            const dot = text("span", "", "point");
            dot.style.left = x + "%";
            dot.style.top = y + "%";
            plot.append(dot);
        });
        line.setAttribute("d", path);
        const fill = document.createElementNS(svg.namespaceURI, "path");
        fill.setAttribute("class", "trend-fill");
        fill.setAttribute("d", area);
        svg.append(fill, line);
        plot.prepend(svg);
        right.append(plot, labels);
        if (annual) {
            const range = low === high ? compact(low) :
                "↓ " + months[values.indexOf(low)] + " " + compact(low) + " · ↑ " + months[values.indexOf(high)] + " " + compact(high);
            labels.textContent = range;
            const cursor = text("span", "", "cursor");
            cursor.hidden = true;
            plot.append(cursor);
            cursors.set(stat.id, index => {
                const y = index == null ? undefined : points[index];
                cursor.hidden = y == null;
                if (index == null) {
                    labels.textContent = range;
                    return;
                }
                const value = values[index];
                labels.textContent = months[index] + " · " + (value == null ? "—" : formatStat(stat, value));
                cursor.style.left = 100 * index / (points.length - 1) + "%";
                if (y != null) cursor.style.top = y + "%";
            });
            let position = 11;
            const select = (index?: number) => cursors.forEach(update => update(index));
            right.tabIndex = 0;
            right.setAttribute("aria-label", label + " · " + t("By month"));
            right.onpointermove = right.onpointerdown = event => {
                const rect = plot.getBoundingClientRect();
                position = Math.max(0, Math.min(11, Math.round((event.clientX - rect.left) / rect.width * 11)));
                select(position);
            };
            right.onpointerleave = event => {
                if (event.pointerType === "mouse" && document.activeElement !== right) select();
            };
            right.onblur = () => select();
            right.onkeydown = event => {
                if (event.key === "Escape") select();
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                position = Math.min(11, Math.max(0, position + (event.key === "ArrowRight" ? 1 : -1)));
                select(position);
            };
        }
        return row;
    }
}
