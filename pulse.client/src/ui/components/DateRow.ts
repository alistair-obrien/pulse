import { periodKey } from "../../utils/DateUtils";
import { Component, ComponentModel } from "./Component";

export class DateRowModel extends ComponentModel<DateRow> {
    readonly component = DateRow;
    
    readonly date: Date;
    readonly minDate:Date;
    readonly maxDate:Date;
    readonly monthly: boolean;
    readonly onPeriodChange?: (monthly: boolean) => void;
    onDateChangeRequest?: (date: Date) => void;

    constructor(args: { 
        date: Date;
        minDate:Date;
        maxDate:Date; 
        monthly?: boolean;
        onPeriodChange?: (monthly: boolean) => void;
        onDateChangeRequest?: (date: Date) => void
    }) {
        super();
        this.date = args.date;
        this.minDate = args.minDate;
        this.maxDate = args.maxDate;
        this.monthly = args.monthly ?? false;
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
        const { date, monthly, minDate, maxDate } = this.model;
        this.weekday.textContent = date.toLocaleDateString("en-GB", monthly ? { month: "long" } : { weekday: "long" });
        this.dateText.textContent = monthly ? String(date.getFullYear()) :
            date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
        const key = periodKey(date, monthly);
        this.prevButton.disabled = key <= periodKey(minDate, monthly);
        this.nextButton.disabled = key >= periodKey(maxDate, monthly);
        this.prevButton.setAttribute("aria-label", monthly ? "Previous month" : "Previous day");
        this.nextButton.setAttribute("aria-label", monthly ? "Next month" : "Next day");
    }

    private move(offset: number) {
        const { date, minDate, maxDate, monthly } = this.model;
        const next = new Date(date);
        if (monthly) {
            next.setMonth(date.getMonth() + offset + 1, 0);
            next.setDate(Math.min(date.getDate(), next.getDate()));
        } else {
            next.setDate(date.getDate() + offset);
        }
        this.model.onDateChangeRequest?.(next < minDate ? minDate : next > maxDate ? maxDate : next);
    }
}
















// SPOOOOOPY
        // this.prevButton.onclick = async () => {
        //     const date = new Date(this.model.date);
        //     date.setDate(date.getDate() - 1);
        //     await this.transitionToDate(date, "right");
        // };

                // this.nextButton.onclick = async () => {
        //     const next = new Date(this.model.date);
        //     next.setDate(next.getDate() + 1);

        //     if (!isFuture(next)) {
        //         await this.transitionToDate(next, "left");

        //     }
        // };