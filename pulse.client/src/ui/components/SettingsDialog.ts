import "../styles/settings-dialog.css";
import { ActionButton, ActionButtonModel } from "./ActionButton";
import { Component, ComponentModel } from "./Component";
import { Div, DivModel } from "./Div";
import { ICONS } from "./ICONS";

type DialogState = "busy" | "error" | "success";

export class SettingsDialogModel extends ComponentModel<SettingsDialog> {
    readonly component = SettingsDialog;
    readonly title: string;
    readonly message: string;
    readonly state?: DialogState;
    readonly field?: { value: string; type: "text" | "password" };
    readonly actions = new DivModel({ className: "dialog-actions" });
    readonly dismissLabel: string;
    readonly onDismiss?: () => void;

    constructor(args: {
        title: string;
        message?: string;
        state?: DialogState;
        field?: { value: string; type: "text" | "password" };
        actions?: ActionButtonModel[];
        dismissLabel?: string;
        onDismiss?: () => void;
    }) {
        super();
        this.title = args.title;
        this.message = args.message ?? "";
        this.state = args.state;
        this.field = args.field;
        this.actions.content = args.actions ?? [];
        this.dismissLabel = args.dismissLabel ?? (args.actions?.length ? "Cancel" : "Done");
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
    private readonly dismissButton = new ActionButton();

    constructor() {
        super("dialog");
        this.dialog = this.root as HTMLDialogElement;
        this.dialog.className = "settings-dialog";
        this.title.id = "settings-dialog-title";
        this.title.setAttribute("aria-live", "polite");
        this.dialog.setAttribute("aria-labelledby", this.title.id);
        this.mark.append(this.icon);
        this.mark.setAttribute("aria-hidden", "true");
        this.append(this.mark, this.title, this.message, this.input, this.actions, this.dismissButton);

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

    isShowing(model: SettingsDialogModel): boolean {
        return this.dialog.open && this.model === model;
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
        this.message.textContent = message;
        this.message.hidden = !message;
        this.input.hidden = !field;
        this.input.type = field?.type ?? "text";
        this.input.value = field?.value ?? "";
        this.input.setAttribute("aria-label", title);
        this.actions.update(actions);
        this.dismissButton.update(new ActionButtonModel({
            labelStr: dismissLabel,
            iconClass: ICONS.None,
            onClick: () => this.dismiss()
        }));

        if (!this.dialog.open) this.dialog.showModal();
        const button = this.actions.root.querySelector("button") ?? this.dismissButton.root;
        (field ? this.input : button).focus();
    }
}
