import type { PeriodSummary } from "../../models/PeriodSummary";
import { fromDateKey } from "../../utils/DateUtils";
import { Component, ComponentModel } from "./Component";

export class ReflectionReviewModel extends ComponentModel<ReflectionReview> {
    readonly component = ReflectionReview;
    readonly reflections: PeriodSummary["reflections"];

    constructor(reflections: PeriodSummary["reflections"]) {
        super();
        this.reflections = reflections;
    }
}

export class ReflectionReview extends Component<ReflectionReviewModel> {
    protected render() {
        this.root.className = "reflection-review";
        this.root.replaceChildren();
        for (const { date, text } of this.model.reflections) {
            const item = document.createElement("details");
            const heading = document.createElement("summary");
            heading.textContent = fromDateKey(date).toLocaleDateString("en-GB", { month: "long" });
            const reflection = document.createElement("p");
            reflection.textContent = text;
            item.append(heading, reflection);
            this.root.append(item);
        }
    }
}
