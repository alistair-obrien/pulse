import { t } from "../../utils/Language";
// Styles
import "../styles/main.css"
import "remixicon/fonts/remixicon.css";

// Components
import { Component, ComponentModel } from "../components/Component";
import { Div} from "../components/Div";
import { Card, CardModel } from "../components/Card";
import { CardHeaderModel } from "../components/CardHeader";
import { ICONS } from "../components/ICONS";
import { MyDayHeader, MyDayHeaderModel } from "../components/MyDayHeader";
import { HeroArea, HeroAreaModel } from "../components/HeroArea";

// Utils
import * as DateUtils from "../../utils/DateUtils";
import { ContextMenu, type ContextMenuModel } from "../components/ContextMenu";
import { SettingsDialog } from "../components/SettingsDialog";
import { PeriodSwitch } from "../components/PeriodSwitch";
import "../styles/monthly.css";

export class MyDayScreenModel extends ComponentModel<MyDayScreen> {
    readonly component = MyDayScreen;
    loading = false;

    contextMenu: ContextMenuModel;
    selectedDate:Date; // TODO: Lets make this obsolete and stick to date keys?
    selectedDateKey:DateUtils.DateKey;
    headerModel:MyDayHeaderModel;
    heroAreaModel:HeroAreaModel;
    metricSectionCardModels: CardModel[];
    myDayActionsModel:CardModel;

    constructor(args: {
        contextMenu: ContextMenuModel;
        selectedDate:Date;
        selectedDateKey:DateUtils.DateKey;
        headerModel:MyDayHeaderModel;
        heroAreaModel: HeroAreaModel;
        metricSectionCardModels: CardModel[];
        myDayActionsModel:CardModel;
    }) {
        super();

        this.contextMenu = args.contextMenu;
        this.selectedDate = args.selectedDate;
        this.selectedDateKey = args.selectedDateKey;
        this.headerModel = args.headerModel;
        this.heroAreaModel = args.heroAreaModel;
        this.metricSectionCardModels = args.metricSectionCardModels;
        this.myDayActionsModel  = args.myDayActionsModel;
    }
}

export class MyDayScreen extends Component<MyDayScreenModel> {
    readonly dialog = new SettingsDialog();
    private readonly period = new PeriodSwitch();
    private readonly loading = new Card();
    private loadingModel?: MyDayScreenModel;
        
    readonly header: MyDayHeader;
    
    private readonly heroArea: HeroArea;
    
    private readonly content: Div;
    
    private readonly metricSectionCardsContainer:Div;
    private readonly metricSectionCards:Card[];

    private readonly myDayActionsCard: Card;

    readonly contextMenu: ContextMenu; 

    constructor() {
        super();

        // The screen container that holds the whole composition
        this.root.className = "screen-container";
        
        // The content inside the screen
        this.content = new Div();
        this.content.className = "content";


        // The header and hero area
        this.header = new MyDayHeader();
        this.header.setContentRoot(this.content);
        
        this.heroArea = new HeroArea();
        this.heroArea.setContentRoot(this.content);
        
        this.metricSectionCards = [];

        this.myDayActionsCard = new Card();
        this.loading.root.setAttribute("role", "status");
        this.loading.root.classList.add("period-loading");

        this.metricSectionCardsContainer = new Div();
        this.metricSectionCardsContainer.className = "metric-cards-section";

        this.header.body.append(
            this.period,
            this.loading,
            this.metricSectionCardsContainer,
            this.myDayActionsCard
        );

        this.root.append(
            this.header.root,
            this.heroArea.root,
            this.content.root,
        );

        this.contextMenu = new ContextMenu();
        this.append(this.contextMenu, this.dialog);

        // enableDaySwipe(container);
        // startAutoSync();
    }

    protected render(): void {
        const row = this.model.headerModel.dateRowModel;
        const period = row.period;
        const editor = this.loadingModel === this.model && document.activeElement instanceof HTMLTextAreaElement
            ? document.activeElement : undefined;
        const editors = () => Array.from(this.metricSectionCardsContainer.root.querySelectorAll("textarea"));
        const focused = editor ? editors().indexOf(editor) : -1;
        this.loadingModel = this.model.loading ? this.model : undefined;
        if (this.root.dataset.period !== period)
            this.header.resetContentScroll();
        this.root.dataset.period = period;
        this.root.classList.toggle("report", period !== "day");
        this.period.update(row);
        this.myDayActionsCard.root.hidden = period !== "day" || this.model.loading;
        this.loading.root.hidden = !this.model.loading;
        if (this.model.loading) {
            this.loading.update(new CardModel({ content: [new CardHeaderModel({
                title: period === "day" ? t("Loading day…") : t("Loading report…"),
                iconClass: ICONS.Loading
            })] }));
        }

        this.header.update(this.model.headerModel);

        this.heroArea.update(this.model.heroAreaModel);

        // Create missing cards
        while (this.metricSectionCards.length < this.model.metricSectionCardModels.length) {
            const card = new Card();
            this.metricSectionCards.push(card);
            this.metricSectionCardsContainer.append(card);
        }

        // Remove extra cards
        while (this.metricSectionCards.length > this.model.metricSectionCardModels.length) {
            const card = this.metricSectionCards.pop()!;
            card.root.remove();
        }

        // Update existing cards
        this.metricSectionCards.forEach((card, i) => {
            card.update(this.model.metricSectionCardModels[i]);
        });

        if (editor && focused >= 0) {
            const field = editors()[focused];
            field?.focus({ preventScroll: true });
            field?.setSelectionRange(editor.selectionStart, editor.selectionEnd);
        }

        this.myDayActionsCard.update(this.model.myDayActionsModel);
        
        this.contextMenu.update(this.model.contextMenu);
    }
}
