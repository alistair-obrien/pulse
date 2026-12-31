import { t } from "../../utils/Language";
import "../styles/settings-dialog.css";
import { ActionButton, ActionButtonModel } from "./ActionButton";
import { Component, ComponentModel } from "./Component";
import { Div, DivModel } from "./Div";
import { ICONS } from "./ICONS";
import { CardModel } from "./Card";
import type { SettingRowModel } from "./SettingRow";

type DialogState = "busy" | "error" | "success";

export class SettingsDialogModel extends ComponentModel<SettingsDialog> {
    readonly component = SettingsDialog;
    readonly title: string;
    readonly message: string;
    readonly state?: DialogState;
    readonly field?: { value: string; type: "text" | "password" | "decimal" };
    readonly actions = new DivModel({ className: "dialog-actions" });
    readonly choices = new DivModel({ className: "setting-list dialog-choices" });
    readonly dismissLabel: string;
    readonly onDismiss?: () => void;

    constructor(args: {
        title: string;
        message?: string;
        state?: DialogState;
        field?: { value: string; type: "text" | "password" | "decimal" };
        actions?: ActionButtonModel[];
        choices?: SettingRowModel[];
        dismissLabel?: string;
        onDismiss?: () => void;
    }) {
        super();
        this.title = args.title;
        this.message = args.message ?? "";
        this.state = args.state;
        this.field = args.field;
        this.actions.content = args.actions ?? [];
        if (args.choices?.length)
            this.choices.content.push(new CardModel({ content: args.choices }));
        this.dismissLabel = args.dismissLabel ?? (args.actions?.length ? t("Cancel") : t("Done"));
        this.onDismiss = args.onDismiss;
    }
}

export class SettingsDialog extends Component<SettingsDialogModel> {
    private readonly dialog: HTMLDialogElement;
    private readonly mark = document.createElement("span");
    private readonly icon = document.createElement("i");
    private readonly title = document.createElement("h2");
    private readonly message = document.createElement("p");
    private readonly input = document.createElement("input");
    private readonly actions = new Div();
    private readonly choices = new Div();
    private readonly dismissButton = new ActionButton();

    constructor() {
        super("dialog");
        this.dialog = this.root as HTMLDialogElement;
        this.dialog.className = "settings-dialog";
        this.title.setAttribute("aria-live", "polite");
        this.mark.append(this.icon);
        this.mark.setAttribute("aria-hidden", "true");
        this.append(this.mark, this.title, this.message, this.input, this.choices, this.actions, this.dismissButton);

        this.dialog.oncancel = event => {
            event.preventDefault();
            this.dismiss();
        };
        this.input.oninput = () => {
            if (this.model.field) this.model.field.value = this.input.value;
        };
        this.input.onkeydown = event => {
            if (event.key === "Enter" && !event.isComposing) {
                event.preventDefault();
                this.actions.root.querySelector("button")?.click();
            }
        };
    }

    isOpen(): boolean {
        return this.dialog.open;
    }

    isShowing(model: SettingsDialogModel): boolean {
        return this.isOpen() && this.model === model;
    }

    close() {
        this.dialog.close();
        this.input.value = "";
    }

    private dismiss() {
        this.close();
        this.model.onDismiss?.();
    }

    protected render(): void {
        const { state, title, message, field, actions, dismissLabel } = this.model;
        this.mark.hidden = !state;
        this.mark.className = state ? "dialog-mark " + state : "";
        if (state) {
            this.icon.className = { busy: ICONS.Loading, error: ICONS.CloudError, success: ICONS.Success }[state];
        }
        this.title.textContent = title;
        this.dialog.setAttribute("aria-label", title);
        this.message.textContent = message;
        this.message.hidden = !message;
        this.input.hidden = !field;
        this.input.type = field?.type === "password" ? "password" : "text";
        this.input.inputMode = field?.type === "decimal" ? "decimal" : "";
        this.input.value = field?.value ?? "";
        this.input.setAttribute("aria-label", title);
        this.choices.update(this.model.choices);
        this.actions.update(actions);
        this.dismissButton.update(new ActionButtonModel({
            labelStr: dismissLabel,
            iconClass: ICONS.None,
            onClick: () => this.dismiss()
        }));

        if (!this.dialog.open) this.dialog.showModal();
        const button = this.choices.root.querySelector("button") ?? this.actions.root.querySelector("button") ?? this.dismissButton.root;
        (field ? this.input : button).focus();
    }
}
