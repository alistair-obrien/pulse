import type { Moment } from "../../models/PeriodSummary";
import { fromDateKey } from "../../utils/DateUtils";
import { Component, ComponentModel } from "./Component";
import { SnapshotImage, SnapshotImageModel } from "./SnapshotImage";

export class MonthMomentsModel extends ComponentModel<MonthMoments> {
    readonly component = MonthMoments;
    readonly moments: Moment[];

    constructor(args: { moments: Moment[] }) {
        super();
        this.moments = args.moments;
    }
}

export class MonthMoments extends Component<MonthMomentsModel> {
    protected render() {
        const strip = document.createElement("div");
        strip.className = "month-moments";
        const detail = document.createElement("div");
        detail.className = "moment-detail";
        detail.setAttribute("aria-live", "polite");
        let selected: HTMLButtonElement | undefined;
        for (const moment of this.model.moments) {
            const button = document.createElement("button");
            const date = fromDateKey(moment.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
            const image = new SnapshotImage();
            image.image.loading = "lazy";
            image.image.decoding = "async";
            image.update(new SnapshotImageModel({ imageUrl: moment.imageUrl }));
            const label = document.createElement("span");
            label.textContent = date;
            button.append(image.root, label);
            button.setAttribute("aria-expanded", "false");
            button.onclick = () => {
                selected?.setAttribute("aria-expanded", "false");
                detail.replaceChildren();
                if (selected === button) {
                    selected = undefined;
                    return;
                }
                selected = button;
                button.setAttribute("aria-expanded", "true");
                const preview = new SnapshotImage();
                preview.update(new SnapshotImageModel({ imageUrl: moment.imageUrl }));
                detail.append(preview.root, moment.reflection);
            };
            strip.append(button);
        }
        this.root.replaceChildren(strip, detail);
    }
}
