import { Component, ComponentModel } from "./Component";
import { DateRow, type DateRowModel } from "./DateRow";
import { Div } from "./Div";
import { PublishButton, type PublishButtonModel } from "./PublishButton";

const DATE_FADE_THRESHOLD = 160;
const DATE_FADE_DISTANCE = 10;

export class MyDayHeaderModel extends ComponentModel<MyDayHeader> {
    readonly component = MyDayHeader;
    readonly dateRowModel: DateRowModel;
    readonly publishButtonModel?: PublishButtonModel;

    constructor(args: { dateRowModel: DateRowModel; publishButtonModel?: PublishButtonModel }) {
        super();
        this.dateRowModel = args.dateRowModel;
        this.publishButtonModel = args.publishButtonModel;
    }
}

export class MyDayHeader extends Component<MyDayHeaderModel> {
    private readonly dateRow = new DateRow();
    private readonly publishButton = new PublishButton();
    private readonly spacer = new Div();
    private content!: Div;
    readonly body = new Div();

    constructor() {
        super();
        this.root.className = "header";
        this.spacer.className = "hero-spacer";
        this.body.className = "header-body";
        this.append(this.dateRow);
    }

    setContentRoot(content: Div) {
        this.content = content;
        content.append(this.spacer, this.body);
        content.root.addEventListener("scroll", () => this.updateScroll());
    }

    private updateScroll() {
        const y = Math.max(0, this.content.root.scrollTop);
        const opacity = 1 - (y - DATE_FADE_THRESHOLD) / DATE_FADE_DISTANCE;
        this.dateRow.style.opacity = String(opacity);
        this.dateRow.style.visibility = opacity <= 0 ? "hidden" : "visible";
        this.root.style.height = `max(0px, calc(var(--hero-area-visible-height) - ${y}px))`;
    }

    get scrollOffset() {
        return Math.max(0, Math.min(this.content.root.scrollTop, this.spacer.root.offsetHeight));
    }

    resetContentScroll(offset = this.scrollOffset) {
        // Return to the first entry without moving the period switch, even on short pages.
        this.body.style.minHeight = `calc(100% - var(--hero-area-visible-height) + ${offset}px)`;
        this.content.root.scrollTop = offset;
        this.updateScroll();
    }

    protected render() {
        this.dateRow.update(this.model.dateRowModel);
        if (this.model.publishButtonModel) {
            this.publishButton.update(this.model.publishButtonModel);
            if (!this.publishButton.root.parentElement) this.root.prepend(this.publishButton.root);
        } else {
            this.publishButton.root.remove();
        }
    }
}
