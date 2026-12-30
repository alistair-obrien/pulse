import "../styles/setting-row.css";
import { Component, ComponentModel } from "./Component";
import { ICONS } from "./ICONS";

export class SettingRowModel extends ComponentModel<SettingRow> {
    readonly component = SettingRow;
    readonly iconClass: string;
    readonly labelStr: string;
    readonly value: string;
    readonly imageUrl?: string;
    readonly previewImages?: string[];
    readonly description?: string;
    readonly isChecked?: () => boolean;
    readonly onClick: () => void;

    constructor(args: {
        iconClass: string;
        labelStr: string;
        value?: string;
        imageUrl?: string;
        previewImages?: string[];
        description?: string;
        isChecked?: () => boolean;
        onClick: () => void;
    }) {
        super();
        this.iconClass = args.iconClass;
        this.labelStr = args.labelStr;
        this.value = args.value ?? "";
        this.imageUrl = args.imageUrl;
        this.previewImages = args.previewImages;
        this.description = args.description;
        this.isChecked = args.isChecked;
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
        if (this.model.description != null) {
            this.root.classList.add("entry-choice");
            const description = document.createElement("span");
            description.textContent = this.model.description;
            this.label.append(description);
        }
        this.value.textContent = this.model.value;
        this.root.classList.toggle("preview-choice", !!this.model.previewImages);
        for (const src of this.model.previewImages ?? []) {
            const image = document.createElement("img");
            image.alt = "";
            image.src = src;
            this.value.append(image);
        }
        if (this.model.imageUrl) {
            const thumbnail = document.createElement("img");
            thumbnail.alt = this.model.value;
            thumbnail.src = this.model.imageUrl;
            this.value.replaceChildren(thumbnail);
        }
        if (this.model.isChecked) {
            const checked = this.model.isChecked();
            this.root.setAttribute("aria-pressed", String(checked));
            if (checked) this.icon.className = ICONS.Success;
        } else {
            this.root.removeAttribute("aria-pressed");
        }
        this.root.onclick = () => {
            this.model.onClick();
            if (this.model.isChecked) this.render();
        };
    }
}
