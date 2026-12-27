import "../styles/shared-journey-entry.css";
import { ActionButton, type ActionButtonModel } from "./ActionButton";
import { Card, CardModel } from "./Card";
import { CardIdHeader, type CardIdHeaderModel } from "./CardIdHeader";
import { Component, ComponentModel } from "./Component";
import { Div } from "./Div";

export class JourneyStepCard extends Component<JourneyStepCardModel> {

    private readonly logCard = new Card();
    private readonly likeButton = new ActionButton();

    constructor() {
        super();

        this.root.className = "shared-journey-entry";
        this.append(this.logCard);
    }

    protected render(): void {
        this.logCard.update(this.model.card);
        if (!this.model.profile) return;

        const header = new Div();
        header.className = "header-row";
        const profile = new CardIdHeader();
        profile.update(this.model.profile);
        const actions = new Div();
        actions.className = "row right-group";
        if (this.model.like) {
            this.updateLike();
            actions.append(this.likeButton);
        }
        if (this.model.options) {
            const options = new ActionButton();
            options.update(this.model.options);
            actions.append(options);
        }
        header.append(profile, actions);
        this.logCard.root.prepend(header.root);
    }

    updateLike() {
        if (this.model.like) this.likeButton.update(this.model.like);
    }
}

export class JourneyStepCardModel extends ComponentModel<JourneyStepCard> {

    readonly component = JourneyStepCard;
    stepId?: number;
    profile?: CardIdHeaderModel;
    like?: ActionButtonModel;
    options?: ActionButtonModel;

    card: CardModel = new CardModel({
        content: []
    });
}
