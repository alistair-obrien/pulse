import { Component, ComponentModel } from "../components/Component";
import { DateRow, type DateRowModel } from "../components/DateRow";
import { Div } from "../components/Div";
import { HeroArea, type HeroAreaModel } from "../components/HeroArea";
import { JourneyStepGroup, type JourneyStepGroupModel } from "../components/JourneyStepGroup";

export class JourneyScreen extends Component<JourneyScreenModel> {
    private readonly hero = new HeroArea();
    private readonly dateRow = new DateRow();
    private readonly group = new JourneyStepGroup();
    private readonly content = new Div();

    constructor() {
        super();
        this.root.className = "screen-container";

        const banner = new Div();
        banner.className = "journey-header";
        const header = new Div();
        header.className = "header";
        header.append(this.dateRow);
        banner.append(this.hero, header);

        this.content.className = "content";
        this.content.append(this.group);
        this.append(banner, this.content);
    }

    protected render() {
        this.hero.update(this.model.heroAreaModel);
        this.dateRow.update(this.model.dateRowModel);
        this.group.update(this.model.group);
        if (!this.model.group.journeyStepCards.length)
            this.content.root.scrollTop = 0;
    }
}

export class JourneyScreenModel extends ComponentModel<JourneyScreen> {
    readonly component = JourneyScreen;
    readonly heroAreaModel: HeroAreaModel;
    readonly dateRowModel: DateRowModel;
    readonly group: JourneyStepGroupModel;

    constructor(args: {
        heroAreaModel: HeroAreaModel;
        dateRowModel: DateRowModel;
        group: JourneyStepGroupModel;
    }) {
        super();
        this.heroAreaModel = args.heroAreaModel;
        this.dateRowModel = args.dateRowModel;
        this.group = args.group;
    }
}
