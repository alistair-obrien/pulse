import { locale, t } from "../../utils/Language";
import { periodKey, periods, periodTitle, type Period } from "../../utils/DateUtils";
import { Component, ComponentModel } from "./Component";

export class DateRowModel extends ComponentModel<DateRow> {
    readonly component = DateRow;
    
    readonly date: Date;
    readonly minDate:Date;
    readonly maxDate:Date;
    readonly period: Period;
    readonly onPeriodChange?: (period: Period) => void;
    onDateChangeRequest?: (date: Date) => void;

    constructor(args: { 
        date: Date;
        minDate:Date;
        maxDate:Date; 
        period?: Period;
        onPeriodChange?: (period: Period) => void;
        onDateChangeRequest?: (date: Date) => void
    }) {
        super();
        this.date = args.date;
        this.minDate = args.minDate;
        this.maxDate = args.maxDate;
        this.period = args.period ?? "day";
        this.onPeriodChange = args.onPeriodChange;
        this.onDateChangeRequest = args.onDateChangeRequest;    
    }
}

// We can either make this generic, or very specialized
export class DateRow extends Component<DateRowModel> {
    
    private dateContainer: HTMLDivElement;
    private weekday: HTMLHeadingElement;
    private dateText: HTMLHeadingElement;
    private prevButton: HTMLButtonElement;
    private nextButton: HTMLButtonElement;

    constructor() {
        super();

        this.root.className = "date-row";
        this.root.id = "date-row";

        this.dateContainer = document.createElement("div");
        this.dateContainer.className = "date-row-container";

        this.weekday = document.createElement("h1");
        this.dateText = document.createElement("h2");
        
        this.dateContainer.append(this.weekday, this.dateText);

        this.prevButton = document.createElement("button");
        this.prevButton.className = "icon-button";
        this.prevButton.innerHTML = `
        <svg 
            xmlns="http://www.w3.org/2000/svg"  
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            stroke-width="2" 
            stroke-linecap="round" 
            stroke-linejoin="round" 
            class="lucide lucide-chevron-left-icon lucide-chevron-left">
            <path d="m15 18-6-6 6-6"/>
        </svg>`

        this.nextButton = document.createElement("button");
        this.nextButton.className = "icon-button";
        this.nextButton.innerHTML = `
            <svg 
                xmlns="http://www.w3.org/2000/svg" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="currentColor" 
                stroke-width="2" 
                stroke-linecap="round" 
                stroke-linejoin="round" 
                class="lucide lucide-chevron-right-icon lucide-chevron-right">
                <path d="m9 18 6-6-6-6"/>
            </svg>`


        this.prevButton.onclick = () => this.move(-1);
        this.nextButton.onclick = () => this.move(1);

        this.root.append(this.prevButton, this.dateContainer, this.nextButton);
    }

    protected render(): void {
        const { date, period, minDate, maxDate } = this.model;
        const start = new Date(date.getFullYear(), date.getMonth() - date.getMonth() % 3, 1);
        const end = new Date(start.getFullYear(), start.getMonth() + 2, 1);
        const short = (d: Date) => d.toLocaleDateString(locale, { month: "short" });
        this.weekday.textContent = period === "day" ? date.toLocaleDateString(locale, { weekday: "long" }) :
            periodTitle(date, period);
        this.dateText.textContent = period === "day" ? date.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) :
            period === "month" ? String(date.getFullYear()) :
            period === "quarter" ? short(start) + " – " + short(end) : new Date(date.getFullYear(), 0, 1).toLocaleDateString(locale, { month: "long" }) + " – " +
                new Date(date.getFullYear(), 11, 1).toLocaleDateString(locale, { month: "long" });
        const key = periodKey(date, period);
        this.prevButton.disabled = key <= periodKey(minDate, period);
        this.nextButton.disabled = key >= periodKey(maxDate, period);
        this.prevButton.setAttribute("aria-label", t("Previous period"));
        this.nextButton.setAttribute("aria-label", t("Next period"));
    }

    private move(offset: number) {
        const { date, minDate, maxDate, period } = this.model;
        const next = new Date(date);
        if (period !== "day") {
            next.setMonth(date.getMonth() + offset * periods[period].months + 1, 0);
            next.setDate(Math.min(date.getDate(), next.getDate()));
        } else {
            next.setDate(date.getDate() + offset);
        }
        this.model.onDateChangeRequest?.(next < minDate ? minDate : next > maxDate ? maxDate : next);
    }
}
