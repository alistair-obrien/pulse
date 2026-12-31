import { t } from "../../utils/Language";
import { Component, ComponentModel } from "../components/Component";
import { ActionButton, ActionButtonModel } from "../components/ActionButton";
import { ICONS } from "../components/ICONS";
import type { DateRowModel } from "../components/DateRow";
import { MyDayHeader, MyDayHeaderModel } from "../components/MyDayHeader";
import { PeriodSwitch } from "../components/PeriodSwitch";
import { Div } from "../components/Div";
import { HeroArea, type HeroAreaModel } from "../components/HeroArea";
import { JourneyStepGroup, type JourneyStepGroupModel } from "../components/JourneyStepGroup";
import { SettingsDialog, SettingsDialogModel } from "../components/SettingsDialog";

export class JourneyScreen extends Component<JourneyScreenModel> {
    readonly dialog = new SettingsDialog();
    private readonly hero = new HeroArea();
    readonly header = new MyDayHeader();
    private readonly period = new PeriodSwitch();
    readonly group = new JourneyStepGroup();
    private readonly content = new Div();
    private readonly filter = new Div();
    private readonly everyone = new ActionButton();
    private readonly onlyMe = new ActionButton();
    private readonly count = document.createElement("span");

    constructor() {
        super();
        this.root.className = "screen-container";

        this.content.className = "content";
        this.header.setContentRoot(this.content);
        this.hero.setContentRoot(this.content);

        const filter = this.filter;
        filter.className = "journey-filter";
        filter.root.setAttribute("role", "group");
        this.everyone.update(new ActionButtonModel({
            labelStr: t("Everyone"), iconClass: ICONS.Everyone, onClick: () => this.selectFilter(false)
        }));
        this.onlyMe.update(new ActionButtonModel({
            labelStr: t("Only Me"), iconClass: ICONS.SettingsName, onClick: () => this.selectFilter(true)
        }));
        this.count.setAttribute("aria-live", "polite");
        filter.append(this.everyone, this.onlyMe, this.count);

        const filters = new Div();
        filters.className = "journey-filters";
        filters.append(this.period, filter);
        this.header.body.append(filters, this.group);
        this.append(this.header, this.hero, this.content, this.dialog);
    }

    showError(title: string) {
        if (this.root.classList.contains("active") && !this.dialog.isOpen()) {
            this.dialog.update(new SettingsDialogModel({ title, state: "error" }));
        }
    }

    private selectFilter(onlyMe: boolean) {
        if (this.model.onlyMe === onlyMe) return;
        this.header.resetContentScroll();
        this.model.onFilterChange(onlyMe);
    }

    protected render() {
        this.hero.update(this.model.heroAreaModel);
        this.header.update(new MyDayHeaderModel({ dateRowModel: this.model.dateRowModel }));
        this.period.update(this.model.dateRowModel);
        this.filter.root.setAttribute("aria-label", t("Show entries by"));
        this.everyone.changeLabel(t("Everyone"));
        this.onlyMe.changeLabel(t("Only Me"));
        this.everyone.root.setAttribute("aria-pressed", String(!this.model.onlyMe));
        this.onlyMe.root.setAttribute("aria-pressed", String(this.model.onlyMe));
        this.count.textContent = this.model.group.label;
        if (!this.model.group.journeyStepCards.length)
            this.header.resetContentScroll();
        this.group.update(this.model.group);
    }
}

export class JourneyScreenModel extends ComponentModel<JourneyScreen> {
    readonly component = JourneyScreen;
    readonly heroAreaModel: HeroAreaModel;
    readonly dateRowModel: DateRowModel;
    group: JourneyStepGroupModel;
    onlyMe: boolean;
    readonly onFilterChange: (onlyMe: boolean) => void;

    constructor(args: {
        heroAreaModel: HeroAreaModel;
        dateRowModel: DateRowModel;
        group: JourneyStepGroupModel;
        onlyMe: boolean;
        onFilterChange: (onlyMe: boolean) => void;
    }) {
        super();
        this.heroAreaModel = args.heroAreaModel;
        this.dateRowModel = args.dateRowModel;
        this.group = args.group;
        this.onlyMe = args.onlyMe;
        this.onFilterChange = args.onFilterChange;
    }
}
