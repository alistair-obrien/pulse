import { t } from "../../utils/Language";
import "../styles/me.css";
import { Component, ComponentModel } from "../components/Component";
import { Div, DivModel } from "../components/Div";
import { ICONS } from "../components/ICONS";
import { ProfileThumbnail, type ProfileThumbnailModel } from "../components/ProfileThumbnail";
import { SettingsDialog } from "../components/SettingsDialog";

export class MeScreen extends Component<MeScreenModel> {
    readonly dialog = new SettingsDialog();

    private readonly title = document.createElement("h2");
    private readonly profile = document.createElement("button");
    private readonly avatar = document.createElement("span");
    private readonly thumbnail = new ProfileThumbnail();
    private readonly name = document.createElement("strong");
    private readonly status = document.createElement("small");
    private readonly menu = new Div();

    constructor() {
        super();
        this.root.className = "screen-container";

        const container = new Div();
        container.className = "me-screen";
        const header = document.createElement("header");

        this.profile.className = "me-profile";
        this.avatar.className = "me-avatar";
        const identity = document.createElement("span");
        identity.className = "me-identity";
        identity.append(this.name, this.status);
        const edit = document.createElement("i");
        edit.className = ICONS.EditTextField;
        this.profile.append(this.avatar, identity, edit);
        header.append(this.title, this.profile);
        container.append(header, this.menu);
        this.append(container, this.dialog);
    }

    protected render(): void {
        const { displayName, profileImage, signedIn, onEditName, menu } = this.model;
        this.title.textContent = t("Me");
        this.name.textContent = displayName || t("Your profile");
        this.status.textContent = signedIn ? t("Signed in") : t("Local profile");
        this.profile.onclick = onEditName;
        if (profileImage) {
            this.thumbnail.update(profileImage);
            this.avatar.replaceChildren(this.thumbnail.root);
        } else if (displayName) {
            this.avatar.textContent = Array.from(displayName)[0].toUpperCase();
        } else {
            const icon = document.createElement("i");
            icon.className = ICONS.AppLogo;
            this.avatar.replaceChildren(icon);
        }
        this.menu.update(menu);
    }
}

export class MeScreenModel extends ComponentModel<MeScreen> {
    readonly component = MeScreen;
    readonly menu = new DivModel({ className: "me-menu setting-list" });
    readonly displayName: string;
    readonly profileImage?: ProfileThumbnailModel;
    readonly signedIn: boolean;
    readonly onEditName: () => void;

    constructor(args: {
        displayName: string;
        profileImage?: ProfileThumbnailModel;
        signedIn: boolean;
        onEditName: () => void;
    }) {
        super();
        this.displayName = args.displayName;
        this.profileImage = args.profileImage;
        this.signedIn = args.signedIn;
        this.onEditName = args.onEditName;
    }
}
