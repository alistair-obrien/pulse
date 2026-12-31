import { t } from "../../utils/Language";
import "../styles/shared-journey-entry.css";
import { periods, type Period } from "../../utils/DateUtils";
import { Component } from "./Component";
import { ActionButton, ActionButtonModel } from "./ActionButton";
import { ICONS } from "./ICONS";
import type { DateRowModel } from "./DateRow";

export class PeriodSwitch extends Component<DateRowModel> {
    private readonly buttons = new Map<Period, ActionButton>();

    constructor() {
        super();
        this.root.className = "journey-filter period-switch";
        this.root.setAttribute("role", "group");
        for (const period of Object.keys(periods) as Period[]) {
            const button = new ActionButton();
            button.update(new ActionButtonModel({
                labelStr: periods[period].label, iconClass: ICONS.None,
                onClick: () => {
                    if (period !== this.model.period) this.model.onPeriodChange?.(period);
                }
            }));
            this.buttons.set(period, button);
            this.append(button);
        }
    }

    protected render() {
        this.root.setAttribute("aria-label", t("Reflection period"));
        for (const [period, button] of this.buttons) {
            button.changeLabel(t(periods[period].label));
            button.root.setAttribute("aria-pressed", String(period === this.model.period));
        }
    }
}
