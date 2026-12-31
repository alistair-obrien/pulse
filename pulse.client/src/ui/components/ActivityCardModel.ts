import { t } from "../../utils/Language";
import { Component, ComponentModel } from "./Component";
import { TimeSpan, TimeSpanModel } from "./TimeSpan";
import type { ActivityTheme } from "../../UserSession";
import { workoutIcon } from "./WORKOUT_ICONS";

export function activityImage(theme: ActivityTheme, type: string): string {
    const icon = workoutIcon(type).key;
    if (theme === "Classic") {
        const classic = icon === "soccer" || icon === "tennis" ? "other" : icon;
        return `/activity icons/${classic}.png`;
    }
    return `/activity icons/${theme.toLowerCase()}/${icon}.webp`;
}

export class ActivityCardModel extends ComponentModel<ActivityCard> {
    readonly component = ActivityCard;

    readonly name: string;
    readonly duration: TimeSpanModel;
    readonly activityType: string;
    readonly theme: ActivityTheme;

    constructor(args: {
        name: string;
        duration: TimeSpanModel;
        activityType: string;
        theme: ActivityTheme;
    }) {
        super();

        this.name = args.name;
        this.duration = args.duration;
        this.activityType = args.activityType;
        this.theme = args.theme;
    }
}

export class ActivityCard extends Component<ActivityCardModel> {

    private name: HTMLElement;
    private duration: TimeSpan;
    private image: HTMLImageElement;

    constructor() {
        super();
        this.root.className = "activity-card";

        this.image = document.createElement("img");
        this.image.className = "activity-icon";

        this.name = document.createElement("div");
        this.name.className = "activity-name";

        this.duration = new TimeSpan();

        this.root.append(
            this.image,
            this.name,
            this.duration.root
        );
    }

    render() {
        this.name.textContent = activityName(this.model.name);

        this.root.classList.toggle("origami", this.model.theme !== "Classic");
        this.image.onerror = () => {
            this.image.onerror = null;
            this.image.src = activityImage(this.model.theme, "other");
        };

        this.image.src = activityImage(this.model.theme, this.model.activityType);
        this.image.alt = "";

        this.duration.update(this.model.duration);
    }
}

export function activityName(activityType: string): string {

    switch (activityType) {
        case "strengthTraining": return t("Strength");
        case "weightlifting": return t("Weights");
        case "swimmingPool": return t("Pool swim");
        case "swimmingOpenWater": return t("Open water");
        case "runningTreadmill": return t("Treadmill");
        case "bikingStationary": return t("Indoor bike");
        case "highIntensityIntervalTraining": return t("HIIT");
        case "stairClimbing": return t("Stairs");
        case "rowingMachine": return t("Indoor row");
    }

    return t(activityType
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/^./, char => char.toUpperCase()));
}
