import { Component, ComponentModel } from "./Component";
import { TimeSpan, TimeSpanModel } from "./TimeSpan";
import type { ActivityTheme } from "../../UserSession";

// Device providers use different names for the same activity.
const activityIcons: Record<string, string[]> = {
    strengthTraining: ["weightlifting", "functionalStrengthTraining", "traditionalStrengthTraining", "calisthenics"],
    walking: [],
    running: ["runningTreadmill"],
    swimming: ["swimmingPool", "swimmingOpenWater", "waterFitness", "scubaDiving", "surfing"],
    hiking: ["climbing", "rockClimbing", "snowshoeing"],
    cycle: ["cycling", "bikingStationary", "handCycling"],
    cardio: ["mixedCardio", "highIntensityIntervalTraining", "elliptical", "stairClimbing", "stairClimbingMachine", "bootCamp"],
    yoga: ["pilates", "stretching", "flexibility"],
    dance: ["dancing", "cardioDance", "socialDance"],
    meditation: ["guidedBreathing", "mindAndBody"],
    rowing: ["rowingMachine", "paddling", "paddleSports"],
    skiing: ["crossCountrySkiing", "downhillSkiing", "snowboarding"],
    nap: ["sleep"],
    soccer: [],
    tennis: ["tableTennis", "racquetball", "badminton", "squash", "pickleball"]
};

export function activityImage(theme: ActivityTheme, type: string): string {
    const icon = Object.keys(activityIcons).find(key => key === type || activityIcons[key].includes(type)) ?? "other";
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
        this.name.textContent = this.getActivityHumanName(this.model.name);

        this.root.classList.toggle("origami", this.model.theme !== "Classic");
        this.image.onerror = () => {
            this.image.onerror = null;
            this.image.src = activityImage(this.model.theme, "other");
        };

        this.image.src = activityImage(this.model.theme, this.model.activityType);
        this.image.alt = "";

        this.duration.update(this.model.duration);
    }

    private getActivityHumanName(activityType: string): string {

        switch (activityType) {
            case "strengthTraining": return "Strength";
            case "weightlifting": return "Weights";
            case "swimmingPool": return "Pool swim";
            case "swimmingOpenWater": return "Open water";
            case "runningTreadmill": return "Treadmill";
            case "bikingStationary": return "Indoor bike";
            case "highIntensityIntervalTraining": return "HIIT";
            case "stairClimbing": return "Stairs";
            case "rowingMachine": return "Indoor row";
        }

        return activityType
            .replace(/([a-z])([A-Z])/g, "$1 $2")
            .replace(/^./, char => char.toUpperCase());
    }
}
