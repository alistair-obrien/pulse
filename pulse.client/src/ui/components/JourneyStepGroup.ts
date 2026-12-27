import { Component, ComponentModel } from "./Component";
import { Div } from "./Div";
import { JourneyStepCard, JourneyStepCardModel } from "./JourneyStepCard";

export class JourneyStepGroupModel extends ComponentModel<JourneyStepGroup> {
    component = JourneyStepGroup;

    label:string;
    journeyStepCards:JourneyStepCardModel[] = []

    constructor(args: { label:string }) {
        super();
        this.label = args.label;
    }
}

export class JourneyStepGroup extends Component<JourneyStepGroupModel> {
    private readonly journeysContainer: Div;
    private journeyStepCards: JourneyStepCard[] = [];

    constructor() {
        super();

        this.journeysContainer = new Div();
        this.root.append(this.journeysContainer.root);
    }

    updateLike(card: JourneyStepCardModel) {
        const index = this.model.journeyStepCards.indexOf(card);
        this.journeyStepCards[index]?.updateLike();
    }

    protected render(): void {
        this.journeysContainer.root.replaceChildren(); // Clear
        this.journeyStepCards = [];

        this.model.journeyStepCards.forEach(element => {

            const journeyStepCard = new JourneyStepCard();
            journeyStepCard.update(element);
            this.journeysContainer.append(journeyStepCard);
            this.journeyStepCards.push(journeyStepCard);
        });
    }
}
