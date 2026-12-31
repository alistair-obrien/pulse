import { language, languages, locale, numericInput, setLanguage, t, type Language } from "../utils/Language";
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
    private readonly onLanguageChange: () => void;

    constructor(
        args: {
            onLanguageChange: () => void;
            userSession:UserSession,
            authService:AuthService,
            externalAPIServices: ExternalAPIMetricsSyncService[],
            cloudSyncService: CloudSyncService,
            deviceMetricsSyncService?: DeviceMetricsSyncService,
            imageService: ImageService
        }
    ) {
        this.screen = new MeScreen();
        this.onLanguageChange = args.onLanguageChange;
        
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
            labelStr: t("Sign in with {0}", loginProviderNames[provider] ?? provider),
            iconClass: loginProviderIcons[provider] ?? ICONS.None,
            onClick: () => this.login(provider)
        }));
    }

    private buildModel() {
        const profile = this.userSession.userData.getUserData();
        const signedIn = this.authService.isLoggedIn();
        const editName = () => this.editField(t("Display name"), profile.displayName ?? "",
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
            labelStr: t("Sign out"),
            iconClass: ICONS.LogOut,
            onClick: () => this.logout()
        })] : this.loginButtons();

        const connections = new CardModel({ content: [
            new SettingRowModel({
                labelStr: t("Cloud sync"),
                iconClass: ICONS.SettingsCloud,
                value: this.syncDialog ? t("Syncing…") : signedIn ? t("On") : t("Off"),
                onClick: () => this.openCloudSync()
            }),
            new SettingRowModel({
                labelStr: t("Device sync"),
                iconClass: ICONS.SettingsHealth,
                value: t("Configure"),
                onClick: () => this.configureDeviceSync()
            })
        ]});

        if (this.deviceMetricsSyncService?.backfill) {
            connections.content.push(new SettingRowModel({
                labelStr: t("Backfill history"), iconClass: ICONS.Monthly,
                value: this.backfillDialog ? t("Importing…") : "Health Connect",
                onClick: () => this.openBackfill()
            }));
        }

        connections.content.push(new SettingRowModel({
            labelStr: t("Import CSV"), iconClass: ICONS.Import,
            value: "Cronometer · Hevy", onClick: () => this.selectCsv()
        }));

        this.externalAPIServices.forEach(service => {
            const title = t("{0} API key", service.name);
            connections.content.push(new SettingRowModel({
                labelStr: title,
                iconClass: ICONS.ExtAPISync,
                onClick: () => this.editField(title, service.getAPIKey(), value => service.setAPIKey(value), "password")
            }));
        });

        const illustrated = this.userSession.myDayTheme !== "Classic";
        const preferences = new CardModel({ content: [
            new SettingRowModel({
                labelStr: t("Language"),
                iconClass: ICONS.SettingsLanguage,
                value: languages[language],
                onClick: () => this.openLanguages()
            }),
            new SettingRowModel({
                labelStr: t("Display name"),
                iconClass: ICONS.SettingsName,
                value: profile.displayName ?? "",
                onClick: editName
            }),
            new SettingRowModel({
                labelStr: t("Profile photo"),
                iconClass: ICONS.SettingsPhoto,
                value: profile.profileImage ? t("Change") : t("Add"),
                onClick: async () => {
                    const image = await this.imageService.selectImage();
                    if (!image) return;
                    this.userSession.userData.setProfileImage(image);
                    this.refresh();
                }
            }),
            new SettingRowModel({
                labelStr: t("My Day theme"),
                iconClass: ICONS.SettingsLandscape,
                value: t(this.userSession.myDayTheme),
                onClick: () => this.openDayThemes()
            })
        ]});
        if (illustrated) {
            preferences.content.push(new SettingRowModel({
                labelStr: t("Daily metric icons"),
                iconClass: ICONS.Unchecked,
                value: this.userSession.metricIcons ? t("On") : t("Off"),
                isChecked: () => this.userSession.metricIcons,
                onClick: () => this.saveAppearance(() => this.userSession.metricIcons = !this.userSession.metricIcons)
            }));
        }
        preferences.content.push(new SettingRowModel({
            labelStr: illustrated ? t("Journey activity icons") : t("Activity icons"),
            iconClass: ICONS.SettingsTheme,
            value: t(this.userSession.activityTheme),
            onClick: () => this.openActivityThemes()
        }));

        this.model.menu.content.push(
            account,
            new CardHeaderModel({ title: t("Connections"), iconClass: ICONS.None }),
            connections,
            new CardHeaderModel({ title: t("Preferences"), iconClass: ICONS.None }),
            preferences,
            new CardModel({ content: [new SettingRowModel({
                labelStr: t("App updates"),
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
                title: t("Couldn’t save preference"), state: "error",
                message: t("Check device storage and try again.")
            }));
            return;
        }
        if (dialog.isOpen()) dialog.close();
        this.refresh();
    }

    private openLanguages() {
        const dialog = this.screen.dialog;
        dialog.update(new SettingsDialogModel({
            title: t("Language"),
            choices: (Object.keys(languages) as Language[]).map(code => new SettingRowModel({
                labelStr: languages[code],
                iconClass: ICONS.Unchecked,
                isChecked: () => language === code,
                onClick: async () => {
                    try {
                        await setLanguage(code);
                    } catch {
                        dialog.update(new SettingsDialogModel({ title: t("Couldn’t save preference"), state: "error" }));
                        return;
                    }
                    dialog.close();
                    this.onLanguageChange();
                    this.refresh();
                }
            })),
            dismissLabel: t("Cancel")
        }));
    }

    private openDayThemes() {
        this.screen.dialog.update(new SettingsDialogModel({
            title: t("My Day theme"),
            message: t("Choose artwork for your daily cards on this device."),
            choices: myDayThemes.map(theme => {
                const preview = myDayArt(theme, "reflections");
                return new SettingRowModel({
                    labelStr: t(theme),
                    iconClass: ICONS.Unchecked,
                    previewImages: preview ? [preview] : [],
                    value: preview ? "" : t("No artwork"),
                    isChecked: () => this.userSession.myDayTheme === theme,
                    onClick: () => this.saveAppearance(() => this.userSession.myDayTheme = theme)
                });
            }),
            dismissLabel: t("Cancel")
        }));
    }

    private openActivityThemes() {
        const dialog = this.screen.dialog;
        const preview = ["strengthTraining", "walking", "running", "swimming"];
        dialog.update(new SettingsDialogModel({
            title: t("Activity icons"),
            message: t("Choose activity icons for Journey and the Classic My Day theme."),
            choices: activityThemes.map(theme => new SettingRowModel({
                labelStr: t(theme),
                iconClass: ICONS.Unchecked,
                previewImages: preview.map(type => activityImage(theme, type)),
                isChecked: () => this.userSession.activityTheme === theme,
                onClick: () => this.saveAppearance(() => this.userSession.activityTheme = theme)
            })),
            dismissLabel: t("Cancel")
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
                    state: "error", title: t("Couldn’t import CSV"),
                    message: error instanceof Error ? error.message : t("Choose a Cronometer or Hevy export.")
                }));
            }
        };
        input.click();
    }

    private previewCsv(data: CsvImport) {
        const metrics = this.userSession.metrics;
        const dialog = this.screen.dialog;
        const { dates, count, kind, skipped } = data;
        const format = (key: string) => fromDateKey(key).toLocaleDateString(locale, {
            day: "numeric", month: "short", year: "numeric"
        });
        const last = dates.at(-1)!;
        const today = toDateKey(new Date());
        const range = dates.length === 1 ? format(last) : format(dates[0]) + " – " + format(last);
        const unit = kind === "workouts" ? "workout" : "day";
        const total = language === "en" ? count + " " + unit + (count === 1 ? "" : "s") :
            t(kind === "workouts" ? "Workouts" : "Days") + " · " + count.toLocaleString(locale);
        const notes = {
            nutrition: t("Cronometer calories, protein, total carbs and fat fill gaps in Health Connect. Manual edits take priority."),
            workouts: t("Use Hevy only for workouts. Dates without workouts in this range become rest days. Future workouts sync from Hevy via Health Connect."),
            measurements: t("Show Hevy measurements in My Day and use weight and body fat in reports. Manual report entries take priority.")
        };
        const save = async (throughToday: boolean) => {
            if (metrics !== this.userSession.metrics) return dialog.close();
            const progress = new SettingsDialogModel({ state: "busy", title: t("Importing…"), dismissLabel: t("Hide") });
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
                    state: "success", title: t("Imported {0}", total),
                    message: t("Saved on this device for My Day and your reports.") +
                        (throughToday ? " " + t("Rest days included through {0}.", format(today)) : "")
                }));
            } catch {
                if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                    state: "error", title: t("Couldn’t save the import"),
                    message: t("Check available device storage and try again.")
                }));
            }
        };
        const actions = [new ActionButtonModel({
            labelStr: t(kind === "workouts" ? "Import workouts" : kind === "nutrition" ? "Import nutrition" : "Import measurements"), iconClass: ICONS.Import, onClick: () => save(false)
        })];
        if (kind === "workouts" && last < today) actions.push(new ActionButtonModel({
            labelStr: t("Import with rest days through today"), iconClass: ICONS.Monthly, onClick: () => save(true)
        }));
        dialog.update(new SettingsDialogModel({
            title: t("Import {0}?", total),
            message: range + "\n" + (skipped ? t("Empty or future days skipped") + " · " + skipped + "\n" : "") +
                notes[kind] + " " + t("Saved on this device only."),
            dismissLabel: t("Cancel"), actions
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
            title: t("Backfill history"),
            message: t("Enter a year to import Health Connect readings for your reports. They stay on this device. Your reflections and manual entries won’t change."),
            field,
            actions: [new ActionButtonModel({
                labelStr: t("Import year"), iconClass: ICONS.Monthly,
                onClick: () => {
                    const year = Number(numericInput(field.value));
                    if (!Number.isInteger(year) || year < 1970 || year > current) {
                        dialog.update(new SettingsDialogModel({
                            title: t("Enter a year from 1970 to {0}", current), state: "error",
                            dismissLabel: t("Try again"), onDismiss: () => dialog.update(picker)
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
        const day = (date: string) => fromDateKey(date).toLocaleDateString(locale, { day: "numeric", month: "short" });
        const lines = [
            nutritionError ? t("Nutrition check failed") + " (" + nutritionError + ")." :
                !nutrition ? t("No nutrition access.") :
                nutrition.date ? t("First nutrition entry") + " · " + day(nutrition.date) + " · " + nutrition.source + " · " +
                    (nutrition.hasCalories ? t("With calories") : t("Without calories")) : t("No nutrition entries found."),
            calorieDays.length ? t("Calorie totals") + " · " + t("Days") + " " + calorieDays.length +
                " · " + t("Starting on {0}", day(calorieDays[0])) : t("No calorie totals.")
        ];
        if (!sources) lines.push(t("No exercise access."));
        else if (!Object.keys(sources).length) lines.push(t("No workouts found."));
        else {
            lines.push(t("Workouts by app"));
            for (const [source, count] of Object.entries(sources)) {
                lines.push(source + " · " + t("Counted") + " " + count.counted +
                    " · " + t("Unknown recording method") + " " + count.unknown +
                    " · " + t("Automatic workouts excluded") + " " + count.automatic);
            }
        }
        return lines.join("\n");
    }

    private async backfill(year: number) {
        const service = this.deviceMetricsSyncService;
        if (!service?.backfill || this.backfillDialog) return;
        const dialog = this.screen.dialog;
        const progress = new SettingsDialogModel({
            state: "busy", title: t("Importing {0}…", year), dismissLabel: t("Hide"),
            message: t("Reading available days from Health Connect.")
        });
        this.backfillDialog = progress;
        dialog.update(progress);
        this.refresh();
        try {
            const { days, history, details } = await service.backfill(year);
            if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                title: !history ? t("History access unavailable") :
                    days ? t("Imported {0}", language === "en" ? days + (days === 1 ? " day" : " days") : t("Days") + " · " + days) : t("No readings found"),
                state: days ? "success" : undefined,
                message: !history ? t("To import a year, allow Pulse to read past data in Health Connect if your device supports it.") :
                    details ? this.backfillDetails(details) :
                    days ? t("Your reports can now use these readings for {0}.", year) : t("Check your Health Connect permissions and the selected year.")
            }));
        } catch {
            if (dialog.isShowing(progress)) dialog.update(new SettingsDialogModel({
                state: "error", title: t("Couldn’t import {0}", year),
                message: t("Check Health Connect access and available device storage, then try again.")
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
                labelStr: t("Save"),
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
            title: t("Cloud sync"),
            message: signedIn ? t("Sync your profile and today’s entries with Pulse.")
                : t("Sign in to save your profile and daily entries to the cloud."),
            actions: signedIn ? [new ActionButtonModel({
                labelStr: t("Sync now"),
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
            title: t("Signing in…"),
            message: t("Connecting your {0} account to Pulse.", name),
            dismissLabel: t("Cancel"),
            onDismiss: () => { cancelled = true; }
        }));

        try {
            await this.authService.login(provider, () => cancelled);
        } catch (error) {
            if (cancelled) return;
            let message = t("Pulse couldn’t complete the connection. Your local data is still on this device.");
            if (error instanceof Error && error.message === "popup_failed_to_open") {
                message = t("Allow pop-ups for Pulse, then try again.");
            } else if (error instanceof Error && error.message === "popup_closed") {
                message = t("The sign-in window closed before you finished.");
            }
            this.screen.dialog.update(new SettingsDialogModel({
                state: "error",
                title: t("Couldn’t sign in"),
                message,
                actions: [new ActionButtonModel({
                    labelStr: t("Try again"),
                    iconClass: ICONS.None,
                    onClick: () => this.login(provider)
                })],
                dismissLabel: t("Stay offline")
            }));
            return;
        }
        if (cancelled) return;
        await this.sync(name);
    }

    private async sync(providerName?: string) {
        const progress = new SettingsDialogModel({
            state: "busy",
            title: t("Syncing…"),
            message: t("Saving your profile and today’s entries to the cloud."),
            dismissLabel: t("Hide")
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
                title: t("Couldn’t sync"),
                message: providerName ? t("You’re signed in, but Pulse couldn’t sync your data.")
                    : t("Pulse couldn’t finish syncing your data. Please try again."),
                actions: [new ActionButtonModel({
                    labelStr: t("Try again"),
                    iconClass: ICONS.None,
                    onClick: () => this.sync()
                })],
                dismissLabel: t("Later")
            }));
            return;
        }

        this.screen.dialog.update(new SettingsDialogModel({
            state: "success",
            title: providerName ? t("You’re signed in") : t("Sync complete"),
            message: providerName ? t("Your {0} account is connected.", providerName) : t("Your profile and today’s entries are synced.")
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
                title: t("Device sync"),
                message: t("Health data isn’t available on this device.")
            }));
            return;
        }
        await this.deviceMetricsSyncService.configure();
    }

    async openPlaystorePage(): Promise<void> {
        window.location.href = "market://details?id=com.pixeldust.pulse"; // TODO: Dont hardcode
    }
}
