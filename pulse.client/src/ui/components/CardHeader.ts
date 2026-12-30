import { Component, ComponentModel} from "./Component";
import type { MyDayTheme } from "../../UserSession";

export function myDayArt(theme: MyDayTheme, section: "reflections" | "recovery" | "nutrition" | "activity" | "snapshots") {
    return theme === "Classic" ? undefined : `/my-day/${theme.toLowerCase()}/${section}.webp`;
}

export class CardHeaderModel extends ComponentModel<CardHeader> {

    readonly component = CardHeader;

    readonly title: string;
    readonly iconClass: string;
    readonly imageUrl?: string;

    constructor(args: {
        title: string;
        iconClass: string;
        imageUrl?: string;
    }) {
        super();

        this.title = args.title;
        this.iconClass = args.iconClass;
        this.imageUrl = args.imageUrl;
    }
}

export class CardHeader extends Component<CardHeaderModel> {
    private readonly icon: HTMLElement;
    private readonly text: HTMLSpanElement;

    constructor() {
        super("h3");

        const row = document.createElement("span");
        row.className = "card-header";

        this.icon = document.createElement("i");
        row.append(this.icon);
        
        this.text = document.createElement("span");
        row.append(this.text);
        
        this.root.append(row);
    }
    
    protected render(): void {
        if (this.model.iconClass) {
            this.icon.className = this.model.iconClass;
        }
        this.text.textContent = this.model.title;
        const image = this.model.imageUrl;
        this.root.classList.toggle("illustrated", !!image);
        this.root.style.setProperty("--header-art", image ? `url("${image}")` : null);
    }
}
