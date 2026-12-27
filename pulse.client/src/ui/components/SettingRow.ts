import { Component, ComponentModel } from "./Component";
import { ICONS } from "./ICONS";

export class SettingRowModel extends ComponentModel<SettingRow> {
    readonly component = SettingRow;
    readonly iconClass: string;
    readonly labelStr: string;
    readonly value: string;
    readonly onClick: () => void;

    constructor(args: {
        iconClass: string;
        labelStr: string;
        value?: string;
        onClick: () => void;
    }) {
        super();
        this.iconClass = args.iconClass;
        this.labelStr = args.labelStr;
        this.value = args.value ?? "";
        this.onClick = args.onClick;
    }
}

export class SettingRow extends Component<SettingRowModel> {
    private readonly icon = document.createElement("i");
    private readonly label = document.createElement("span");
    private readonly value = document.createElement("small");

    constructor() {
        super("button");
        this.root.className = "setting-row";
        const arrow = document.createElement("i");
        arrow.className = ICONS.SettingsNext;
        this.root.append(this.icon, this.label, this.value, arrow);
    }

    protected render(): void {
        this.icon.className = this.model.iconClass;
        this.label.textContent = this.model.labelStr;
        this.value.textContent = this.model.value;
        this.root.onclick = this.model.onClick;
    }
}
