import "../styles/shared-journey-entry.css";
import { Component } from "./Component";
import { ActionButton, ActionButtonModel } from "./ActionButton";
import type { DateRowModel } from "./DateRow";
import { ICONS } from "./ICONS";

export class PeriodSwitch extends Component<DateRowModel> {
    private readonly daily = new ActionButton();
    private readonly monthly = new ActionButton();

    constructor() {
        super();
        this.root.className = "journey-filter period-switch";
        this.root.setAttribute("role", "group");
        this.root.setAttribute("aria-label", "Reflection period");
        this.daily.update(new ActionButtonModel({
            labelStr: "Daily", iconClass: ICONS.MyDay, onClick: () => this.select(false)
        }));
        this.monthly.update(new ActionButtonModel({
            labelStr: "Monthly", iconClass: ICONS.Monthly, onClick: () => this.select(true)
        }));
        this.append(this.daily, this.monthly);
    }

    private select(monthly: boolean) {
        if (monthly !== this.model.monthly) this.model.onPeriodChange?.(monthly);
    }

    protected render() {
        this.daily.root.setAttribute("aria-pressed", String(!this.model.monthly));
        this.monthly.root.setAttribute("aria-pressed", String(this.model.monthly));
    }
}
