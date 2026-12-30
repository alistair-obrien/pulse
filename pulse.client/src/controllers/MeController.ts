import type { AuthService } from "../services/AuthService";
import type { ExternalAPIMetricsSyncService } from "../services/ExternalAPIMetricsSyncService";
import { ActionButtonModel } from "../ui/components/ActionButton";
import { activityImage } from "../ui/components/ActivityCardModel";
import { CardModel } from "../ui/components/Card";
import { CardHeaderModel, myDayArt } from "../ui/components/CardHeader";
import { ICONS } from "../ui/components/ICONS";
import { DivModel } from "../ui/components/Div";
import { SettingRowModel } from "../ui/components/SettingRow";
import { SettingsDialogModel } from "../ui/components/SettingsDialog";
import { MeScreen, MeScreenModel } from "../ui/screens/Me";
import { ProfileThumbnailModel } from "../ui/components/ProfileThumbnail";
import { activityThemes, myDayThemes, type UserSession } from "../UserSession";
import type { CloudSyncService } from "../services/CloudSyncService";
import type { CsvImport } from "../services/CsvImport";
import type { BackfillDetails, DeviceMetricsSyncService } from "../services/DeviceMetricsSyncService";
import { fromDateKey, toDateKey } from "../utils/DateUtils";
import type { ImageService } from "../services/ImageService";

const loginProviderNames: Record<string, string> = {
    google: "Google",
    facebook: "Facebook",
    apple: "Apple",
    twitter: "Twitter",
};
const loginProviderIcons: Record<string, string> = {
    google: ICONS.GoogleLogin,
    facebook: ICONS.FacebookLogin,
    apple: ICONS.AppleLogin,
    twitter: ICONS.TwitterLogin,
};

export class MeController {
    model!:MeScreenModel;
    screen:MeScreen;

    private readonly userSession:UserSession;
    private readonly authService:AuthService;
    private readonly externalAPIServices:ExternalAPIMetricsSyncService[];
    private readonly cloudSyncService: CloudSyncService;
    private readonly deviceMetricsSyncService: DeviceMetricsSyncService | undefined;
    private readonly imageService: ImageService;
    private syncDialog?: SettingsDialogModel;
    private backfillDialog?: SettingsDialogModel;

    constructor(
        args: {
            userSession:UserSession,
            authService:AuthService,
            externalAPIServices: ExternalAPIMetricsSyncService[],
            cloudSyncService: CloudSyncService,
            deviceMetricsSyncService?: DeviceMetricsSyncService,
            imageService: ImageService
        }
    ) {
        this.screen = new MeScreen();
        
        this.userSession = args.userSession;
        this.authService = args.authService;
        this.externalAPIServices = args.externalAPIServices;
        this.cloudSyncService = args.cloudSyncService;
        this.deviceMetricsSyncService = args.deviceMetricsSyncService;
        this.imageService = args.imageService;

        this.refresh();
    }

    private loginButtons(): ActionButtonModel[] {
        return this.authService.availableProviders.map(provider => new ActionButtonModel({
            labelStr: `Sign in with ${loginProviderNames[provider] ?? provider}`,
            iconClass: loginProviderIcons[provider] ?? ICONS.None,
            onClick: () => this.login(provider)
        }));
    }

    private buildModel() {
        const profile = this.userSession.userData.getUserData();
        const signedIn = this.authService.isLoggedIn();
        const editName = () => this.editField("Display name", profile.displayName ?? "",
            value => this.userSession.userData.setDisplayName(value));

        this.model = new MeScreenModel({
            displayName: profile.displayName ?? "",
            profileImage: profile.profileImage
                ? new ProfileThumbnailModel({ imageUrl: profile.profileImage }) : undefined,
            signedIn,
            onEditName: editName
        });

        const account = new DivModel({ className: "me-account" });
        account.content = signedIn ? [new ActionButtonModel({
            labelStr: "Sign out",
            iconClass: ICONS.LogOut,
            onClick: () => this.logout()
        })] : this.loginButtons();

        const connections = new CardModel({ content: [
            new SettingRowModel({
                labelStr: "Cloud sync",
                iconClass: ICONS.SettingsCloud,
                value: this.syncDialog ? "Syncing…" : signedIn ? "On" : "Off",
                onClick: () => this.openCloudSync()
            }),
            new SettingRowModel({
                labelStr: "Device sync",
                iconClass: ICONS.SettingsHealth,
                value: "Configure",
                onClick: () => this.configureDeviceSync()
            })
        ]});

        if (this.deviceMetricsSyncService?.backfill) {
            connections.content.push(new SettingRowModel({
                labelStr: "Backfill history", iconClass: ICONS.Monthly,
                value: this.backfillDialog ? "Importing…" : "Health Connect",
                onClick: () => this.openBackfill()
            }));
        }

        connections.content.push(new SettingRowModel({
            labelStr: "Import CSV", iconClass: ICONS.Import,
            value: "Cronometer · Hevy", onClick: () => this.selectCsv()
        }));

        this.externalAPIServices.forEach(service => {
            const title = `${service.name} API key`;
            connections.content.push(new SettingRowModel({
                labelStr: title,
                iconClass: ICONS.ExtAPISync,
                onClick: () => this.editField(title, service.getAPIKey(), value => service.setAPIKey(value), "password")
            }));
        });

        const illustrated = this.userSession.myDayTheme !== "Classic";
        const preferences = new CardModel({ content: [
            new SettingRowModel({
                labelStr: "Display name",
                iconClass: ICONS.SettingsName,
                value: profile.displayName ?? "",
                onClick: editName
            }),
            new SettingRowModel({
                labelStr: "Profile photo",
                iconClass: ICONS.SettingsPhoto,
                value: profile.profileImage ? "Change" : "Add",
                onClick: async () => {
                    const image = await this.imageService.selectImage();
                    if (!image) return;
                    this.userSession.userData.setProfileImage(image);
                    this.refresh();
                }
            }),
            new SettingRowModel({
                labelStr: "My Day theme",
                iconClass: ICONS.SettingsLandscape,
                value: this.userSession.myDayTheme,
                onClick: () => this.openDayThemes()
            })
        ]});
        if (illustrated) {
            preferences.content.push(new SettingRowModel({
                labelStr: "Daily metric icons",
                iconClass: ICONS.Unchecked,
                value: this.userSession.metricIcons ? "On" : "Off",
                isChecked: () => this.userSession.metricIcons,
                onClick: () => this.saveAppearance(() => this.userSession.metricIcons = !this.userSession.metricIcons)
            }));
        }
        preferences.content.push(new SettingRowModel({
            labelStr: illustrated ? "Journey activity icons" : "Activity icons",
            iconClass: ICONS.SettingsTheme,
            value: this.userSession.activityTheme,
            onClick: () => this.openActivityThemes()
        }));

        this.model.menu.content.push(
            account,
            new CardHeaderModel({ title: "Connections", iconClass: ICONS.None }),
            connections,
            new CardHeaderModel({ title: "Preferences", iconClass: ICONS.None }),
            preferences,
            new CardModel({ content: [new SettingRowModel({
                labelStr: "App updates",
                iconClass: ICONS.GooglePlayStore,
                value: "Google Play",
                onClick: () => this.openPlaystorePage()
            })] })
        );
    }

    refresh() {
        this.buildModel();
        this.screen.update(this.model);
    }

    private saveAppearance(save: () => void) {
        const dialog = this.screen.dialog;
        try {
            save();
        } catch {
            dialog.update(new SettingsDialogModel({
                title: "Couldn’t save preference", state: "error",
                message: "Check device storage and try again."
            }));
            return;
        }
        if (dialog.isOpen()) dialog.close();
        this.refresh();
    }

    private openDayThemes() {
        this.screen.dialog.update(new SettingsDialogModel({
            title: "My Day theme",
            message: "Choose artwork for your daily cards on this device.",
            choices: myDayThemes.map(theme => {
                const preview = myDayArt(theme, "reflections");
                return new SettingRowModel({
                    labelStr: theme,
                    iconClass: ICONS.Unchecked,
                    previewImages: preview ? [preview] : [],
                    value: preview ? "" : "No artwork",
                    isChecked: () => this.userSession.myDayTheme === theme,
                    onClick: () => this.saveAppearance(() => this.userSession.myDayTheme = theme)
                });
            }),
            dismissLabel: "Cancel"
        }));
    }

    private openActivityThemes() {
        const dialog = this.screen.dialog;
        const preview = ["strengthTraining", "walking", "running", "swimming"];
        dialog.update(new SettingsDialogModel({
            title: "Activity icons",
            message: "Choose activity icons for Journey and the Classic My Day theme.",
            choices: activityThemes.map(theme => new SettingRowModel({
                labelStr: theme,
                iconClass: ICONS.Unchecked,
                previewImages: preview.map(type => activityImage(theme, type)),
                isChecked: () => this.userSession.activityTheme === theme,
                onClick: () => this.saveAppearance(() => this.userSession.activityTheme = theme)
            })),
            dismissLabel: "Cancel"
        }));
    }

    private selectCsv() {
        const metrics = this.userSession.metrics;
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".csv,text/csv,text/plain,application/vnd.ms-excel";
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const [csv, { parseCsv }] = await Promise.all([file.text(), import("../services/CsvImport")]);
                if (metrics === this.userSession.metrics) this.previewCsv(parseCsv(csv));
            } catch (error) {
                if (metrics === this.userSession.metrics) this.screen.dialog.update(new SettingsDialogModel({
                    state: "error", title: "Couldn’t import CSV",
                    message: error instanceof Error ? error.message : "Choose a Cronometer or Hevy export."
                }));
            }
        };
        input.click();
    }

    private previewCsv(data: CsvImport) {
        const metrics = this.userSession.metrics;
        const dialog = this.screen.dialog;
        const { dates, count, kind, skipped } = data;
        const format = (key: string) => fromDateKey(key).toLocaleDateString("en-GB", {
            day: "numeric", month: "short", year: "numeric"
        });
        const last = dates.at(-1)!;
        const today = toDateKey(new Date());
        const range = dates.length === 1 ? format(last) : format(dates[0]) + " – " + format(last);
        const unit = kind === "workouts" ? "workout" : "day";
        const total = count + " " + unit + (count === 1 ? "" : "s");
        const notes = {
            nutrition: "Cronometer calories, protein, total carbs and fat fill gaps in Health Connect. Manual edits take priority.",
            workouts: "Use Hevy only for workouts. Dates without workouts in this range become rest days. Future workouts sync from Hevy via Health Connect.",
            measurements: "Show Hevy measurements in My Day and use weight and body fat in reports. Manual report entries take priority."
        };
        const save = async (throughToday: boolean) => {
            if (metrics !== this.userSession.metrics) return dialog.close();
            const progress = new SettingsDialogModel({ state: "busy", title: "Importing " + kind + "…", dismissLabel: "Hide" });
            dialog.update(progress);
            try {
                const readings = [...data.readings];
                if (throughToday) {
                    const d = fromDateKey(last);
                    while (toDateKey(d) < today) {
                        d.setDate(d.getDate() + 1);
                        const date = toDateKey(d);
                        readings.push({ date, id: "WorkoutCount", value: 0 }, { date, id: "Activities", value: [] });
                    }
                }
                await metrics.saveImportedReadings(readings);
                if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                    state: "success", title: "Imported " + total,
                    message: "Saved on this device for My Day and your reports." +
                        (throughToday ? " Rest days included through " + format(today) + "." : "")
                }));
            } catch {
                if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                    state: "error", title: "Couldn’t save " + kind,
                    message: "Check available device storage and try again."
                }));
            }
        };
        const actions = [new ActionButtonModel({
            labelStr: "Import " + kind, iconClass: ICONS.Import, onClick: () => save(false)
        })];
        if (kind === "workouts" && last < today) actions.push(new ActionButtonModel({
            labelStr: "Import with rest days through today", iconClass: ICONS.Monthly, onClick: () => save(true)
        }));
        dialog.update(new SettingsDialogModel({
            title: "Import " + total + "?",
            message: range + "\n" + (skipped ? "Skipped " + skipped + " empty or future " + (skipped === 1 ? "day." : "days.") + "\n" : "") +
                notes[kind] + " Saved on this device only.",
            dismissLabel: "Cancel", actions
        }));
    }

    private openBackfill() {
        const dialog = this.screen.dialog;
        if (this.backfillDialog) {
            dialog.update(this.backfillDialog);
            return;
        }
        const current = new Date().getFullYear();
        const field = { value: String(current), type: "decimal" as const };
        const picker = new SettingsDialogModel({
            title: "Backfill history",
            message: "Enter a year to import Health Connect readings for your reports. They stay on this device. Your reflections and manual entries won’t change.",
            field,
            actions: [new ActionButtonModel({
                labelStr: "Import year", iconClass: ICONS.Monthly,
                onClick: () => {
                    const year = Number(field.value);
                    if (!Number.isInteger(year) || year < 1970 || year > current) {
                        dialog.update(new SettingsDialogModel({
                            title: "Enter a year from 1970 to " + current, state: "error",
                            dismissLabel: "Try again", onDismiss: () => dialog.update(picker)
                        }));
                        return;
                    }
                    void this.backfill(year);
                }
            })]
        });
        dialog.update(picker);
    }

    private backfillDetails({ nutrition, nutritionError, calorieDays, sources }: BackfillDetails) {
        const day = (date: string) => fromDateKey(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
        const lines = [
            nutritionError ? "Nutrition check failed (" + nutritionError + ")." :
                !nutrition ? "No nutrition access." :
                nutrition.date ? "First nutrition entry on " + day(nutrition.date) + " from " + nutrition.source +
                    (nutrition.hasCalories ? " with calories." : " without calories.") : "No nutrition entries found.",
            calorieDays.length ? "Calorie totals for " + calorieDays.length + (calorieDays.length === 1 ? " day" : " days") +
                " starting " + day(calorieDays[0]) + "." : "No calorie totals."
        ];
        if (!sources) lines.push("No exercise access.");
        else if (!Object.keys(sources).length) lines.push("No workouts found.");
        else {
            lines.push("Workouts by app");
            for (const [source, count] of Object.entries(sources)) {
                lines.push(source + " · " + count.counted + " counted (" + count.unknown +
                    " with unknown method), " + count.automatic + " automatic excluded.");
            }
        }
        return lines.join("\n");
    }

    private async backfill(year: number) {
        const service = this.deviceMetricsSyncService;
        if (!service?.backfill || this.backfillDialog) return;
        const dialog = this.screen.dialog;
        const progress = new SettingsDialogModel({
            state: "busy", title: "Importing " + year + "…", dismissLabel: "Hide",
            message: "Reading available days from Health Connect."
        });
        this.backfillDialog = progress;
        dialog.update(progress);
        this.refresh();
        try {
            const { days, history, details } = await service.backfill(year);
            if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                title: !history ? "History access unavailable" :
                    days ? "Imported " + days + (days === 1 ? " day" : " days") : "No readings found",
                state: days ? "success" : undefined,
                message: !history ? "To import a year, allow Pulse to read past data in Health Connect if your device supports it." :
                    details ? this.backfillDetails(details) :
                    days ? "Your reports can now use these readings for " + year + "." : "Check your Health Connect permissions and the selected year."
            }));
        } catch {
            if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                state: "error", title: "Couldn’t import " + year,
                message: "Check Health Connect access and available device storage, then try again."
            }));
        } finally {
            this.backfillDialog = undefined;
            this.refresh();
        }
    }

    private editField(title: string, value: string, save: (value: string) => void, type: "text" | "password" = "text") {
        const field = { value, type };
        this.screen.dialog.update(new SettingsDialogModel({
            title, field,
            actions: [new ActionButtonModel({
                labelStr: "Save",
                iconClass: ICONS.None,
                onClick: () => {
                    save(field.value.trim());
                    this.screen.dialog.close();
                    this.refresh();
                }
            })]
        }));
    }

    private openCloudSync() {
        if (this.syncDialog) {
            this.screen.dialog.update(this.syncDialog);
            return;
        }
        const signedIn = this.authService.isLoggedIn();
        this.screen.dialog.update(new SettingsDialogModel({
            title: "Cloud sync",
            message: signedIn ? "Sync your profile and today’s entries with Pulse."
                : "Sign in to save your profile and daily entries to the cloud.",
            actions: signedIn ? [new ActionButtonModel({
                labelStr: "Sync now",
                iconClass: ICONS.None,
                onClick: () => this.sync()
            })] : this.loginButtons()
        }));
    }

    async logout() {
        await this.authService.logout();
        this.refresh();
    }

    async login(provider: string) {
        const name = loginProviderNames[provider] ?? provider;
        let cancelled = false;
        this.screen.dialog.update(new SettingsDialogModel({
            state: "busy",
            title: "Signing in…",
            message: `Connecting your ${name} account to Pulse.`,
            dismissLabel: "Cancel",
            onDismiss: () => { cancelled = true; }
        }));

        try {
            await this.authService.login(provider, () => cancelled);
        } catch (error) {
            if (cancelled) return;
            let message = "Pulse couldn’t complete the connection. Your local data is still on this device.";
            if (error instanceof Error && error.message === "popup_failed_to_open") {
                message = "Allow pop-ups for Pulse, then try again.";
            } else if (error instanceof Error && error.message === "popup_closed") {
                message = "The sign-in window closed before you finished.";
            }
            this.screen.dialog.update(new SettingsDialogModel({
                state: "error",
                title: "Couldn’t sign in",
                message,
                actions: [new ActionButtonModel({
                    labelStr: "Try again",
                    iconClass: ICONS.None,
                    onClick: () => this.login(provider)
                })],
                dismissLabel: "Stay offline"
            }));
            return;
        }
        if (cancelled) return;
        await this.sync(name);
    }

    private async sync(providerName?: string) {
        const progress = new SettingsDialogModel({
            state: "busy",
            title: "Syncing…",
            message: "Saving your profile and today’s entries to the cloud.",
            dismissLabel: "Hide"
        });
        this.syncDialog = progress;
        this.screen.dialog.update(progress);
        this.refresh();

        const synced = await this.cloudSyncService.sync(new Date());
        if (this.syncDialog !== progress) return;
        this.syncDialog = undefined;
        this.refresh();
        if (!this.screen.dialog.isShowing(progress)) return;

        if (!synced) {
            this.screen.dialog.update(new SettingsDialogModel({
                state: "error",
                title: "Couldn’t sync",
                message: providerName ? "You’re signed in, but Pulse couldn’t sync your data."
                    : "Pulse couldn’t finish syncing your data. Please try again.",
                actions: [new ActionButtonModel({
                    labelStr: "Try again",
                    iconClass: ICONS.None,
                    onClick: () => this.sync()
                })],
                dismissLabel: "Later"
            }));
            return;
        }

        this.screen.dialog.update(new SettingsDialogModel({
            state: "success",
            title: providerName ? "You’re signed in" : "Sync complete",
            message: providerName ? `Your ${providerName} account is connected.` : "Your profile and today’s entries are synced."
        }));
    }

    async registerEmail(email:string, password:string) {
        try {
            await this.authService.registerEmail({
                email: email,
                password: password
            });
            this.refresh();
        }
        catch (e) {
            console.error(e);
        }
    }
    
    async loginEmail(email:string, password:string) {
        try {
            await this.authService.loginEmail({ 
                email: email, 
                password: password });
            this.refresh();
        }
        catch (e) {
            console.error(e);
        }
    }
    
    async configureDeviceSync() {
        if (!this.deviceMetricsSyncService || !await this.deviceMetricsSyncService.isAvailable()) {
            this.screen.dialog.update(new SettingsDialogModel({
                title: "Device sync",
                message: "Health data isn’t available on this device."
            }));
            return;
        }
        await this.deviceMetricsSyncService.configure();
    }

    async openPlaystorePage(): Promise<void> {
        window.location.href = "market://details?id=com.pixeldust.pulse"; // TODO: Dont hardcode
    }
}
