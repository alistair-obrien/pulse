import type { API } from "../api/API";
import { MetricTypeIds, type MetricTypeId, type MetricTypes } from "../models/MetricRegistry";
import { JourneyStep } from "../models/JourneyStep";
import type { AuthService } from "../services/AuthService";
import type { CloudSyncService } from "../services/CloudSyncService";
import { fromDateKey, getHoursAndMinutesStrFromTime, toDateKey } from "../utils/DateUtils";
import { JourneyScreen, JourneyScreenModel } from "../ui/screens/Journey";
import { DivModel } from "../ui/components/Div";
import { ICONS } from "../ui/components/ICONS";
import { MetricTextModel } from "../ui/components/MetricText";
import { MetricCardModel } from "../ui/components/MetricCard";
import { JourneyStepCardModel } from "../ui/components/JourneyStepCard";
import { ProfileThumbnailModel } from "../ui/components/ProfileThumbnail";
import { CardIdHeaderModel } from "../ui/components/CardIdHeader";
import { CardHeaderModel } from "../ui/components/CardHeader";
import { ActionButtonModel } from "../ui/components/ActionButton";
import { JourneyStepGroupModel } from "../ui/components/JourneyStepGroup";
import type { PulseApp } from "../ui/PulseApp";
import { ReflectionTextModel } from "../ui/components/ReflectionText";
import type { UserSession } from "../UserSession";
import { ActivityCardModel } from "../ui/components/ActivityCardModel";
import { TimeSpanModel } from "../ui/components/TimeSpan";
import { InlineMetricModel } from "../ui/components/InlineMetric";
import { ContextMenuModel } from "../ui/components/ContextMenu";
import { DateRowModel } from "../ui/components/DateRow";
import { HeroAreaModel } from "../ui/components/HeroArea";
import { SnapshotImageModel } from "../ui/components/SnapshotImage";
import { ImageSlideGalleryModel } from "../ui/components/SnapshotImageGallery";
import { SettingsDialogModel } from "../ui/components/SettingsDialog";
import { SettingRowModel } from "../ui/components/SettingRow";
import landscape from "../ui/assets/me-landscape.svg";

const nutrition = [
    { id: MetricTypeIds.Nutrition_Calories, name: "Calories", unit: "kcal" },
    { id: MetricTypeIds.Nutrition_Protein, name: "Protein", unit: "g" },
    { id: MetricTypeIds.Nutrition_Carbs, name: "Carbs", unit: "g" },
    { id: MetricTypeIds.Nutrition_Fat, name: "Fat", unit: "g" }
];

const stats = [
    { id: MetricTypeIds.Activities, name: "Activities", unit: "" },
    { id: MetricTypeIds.Steps, name: "Steps", unit: "" },
    { id: MetricTypeIds.Sleep, name: "Sleep", unit: "" },
    { id: MetricTypeIds.RestingHeartRate, name: "Resting HR", unit: "bpm" },
    ...nutrition
];

export class JourneyController {
    model: JourneyScreenModel;
    readonly screen = new JourneyScreen();
    private steps?: JourneyStep[];

    private readonly userSession: UserSession;
    private readonly authService: AuthService;
    private readonly cloudSyncService: CloudSyncService;
    private readonly api: API;
    private readonly pulseApp: PulseApp;

    constructor(args: {
        userSession: UserSession;
        authService: AuthService;
        cloudSyncService: CloudSyncService;
        api: API;
        pulseApp: PulseApp;
    }) {
        this.userSession = args.userSession;
        this.authService = args.authService;
        this.cloudSyncService = args.cloudSyncService;
        this.api = args.api;
        this.pulseApp = args.pulseApp;
        this.model = this.buildModel(new Date());
    }

    private buildModel(date: Date) {
        const today = new Date();
        const minDate = new Date(today);
        minDate.setDate(today.getDate() - 300);

        return new JourneyScreenModel({
            heroAreaModel: new HeroAreaModel({ imageUrl: landscape }),
            dateRowModel: new DateRowModel({
                date, minDate, maxDate: today,
                onDateChangeRequest: next => this.refresh(next)
            }),
            group: new JourneyStepGroupModel({ label: "Loading…" }),
            onlyMe: this.model?.onlyMe ?? false,
            onFilterChange: onlyMe => {
                this.model.onlyMe = onlyMe;
                if (this.steps) this.model.group = this.buildGroup(this.steps);
                this.screen.update(this.model);
            }
        });
    }

    async refresh(date = this.model.dateRowModel.date, showLoading = true) {
        const model = this.buildModel(date);
        if (showLoading) {
            this.steps = undefined;
            this.screen.update(model);
        }
        this.model = model;
        try {
            const steps = await this.getAllJourneySteps(date);
            if (model !== this.model) return;

            this.steps = steps;
            model.group = this.buildGroup(steps);
        } catch {
            if (model !== this.model) return;
            this.steps = undefined;
            model.group.label = "Couldn’t load Journey";
        }
        this.screen.update(model);
    }

    private buildGroup(steps: JourneyStep[]) {
        const group = new JourneyStepGroupModel({ label: "0 reflections" });
        let reflections = 0;
        for (const step of steps) {
            const mine = step.userId === this.userSession.userId;
            if (this.model.onlyMe && !mine) continue;
            const card = this.buildCard(step, mine);
            if (!card) continue;
            if (step.getMetric(MetricTypeIds.Reflection).trim()) reflections++;
            group.journeyStepCards.push(card);
        }

        const count = group.journeyStepCards.length;
        if (count === 0) {
            const dateKey = toDateKey(this.model.dateRowModel.date);
            const empty = new JourneyStepCardModel();
            const title = this.model.onlyMe && this.authService.isLoggedIn()
                ? "You haven’t shared this day yet" : "No entries for this day";
            empty.card.content.push(
                new CardHeaderModel({ title, iconClass: ICONS.Reflection }),
                new ActionButtonModel({
                    labelStr: "Write a reflection in My Day", iconClass: ICONS.Edit,
                    onClick: () => this.pulseApp.openMyDayAtDate(dateKey)
                })
            );
            group.journeyStepCards.push(empty);
        } else if (count === reflections) {
            group.label = count === 1 ? "1 reflection" : count + " reflections";
        } else {
            group.label = count === 1 ? "1 entry" : count + " entries";
        }
        return group;
    }

    private buildCard(step: JourneyStep, mine: boolean) {
        const card = new JourneyStepCardModel();
        const content = card.card.content;
        const signedIn = this.authService.isLoggedIn();
        const header = new DivModel({ className: "header-row" });
        const actions = new DivModel({ className: "row right-group" });
        header.content.push(new CardIdHeaderModel({
            userName: (step.userName || "Pulse user") + (mine ? " (You)" : ""),
            userImage: new ProfileThumbnailModel({ imageUrl: step.userProfilePicture })
        }), actions);

        if (signedIn) {
            actions.content.push(new ActionButtonModel({
                iconClass: step.liked ? ICONS.LikeFilled : ICONS.Like,
                labelStr: step.likesCount.toLocaleString(),
                onClick: async () => {
                    try {
                        await this.api.likeJourneyStep(step.id);
                        if (step.date === toDateKey(this.model.dateRowModel.date)) await this.refresh(this.model.dateRowModel.date, false);
                    } catch {
                        this.showError("Couldn’t update like");
                    }
                }
            }));
        }
        if (mine) {
            actions.content.push(new ActionButtonModel({
                iconClass: ICONS.Options, labelStr: "",
                onClick: () => this.openOptions(step)
            }));
        }

        const text = step.getMetric(MetricTypeIds.Reflection);
        if (text.trim()) content.push(new ReflectionTextModel({ text }));

        const snapshotModels = step.getMetric(MetricTypeIds.Snapshots)
            .filter(snapshot => snapshot.imageUrl)
            .map(snapshot => new SnapshotImageModel({ imageUrl: snapshot.imageUrl }));
        if (snapshotModels.length === 1) content.push(snapshotModels[0]);
        if (snapshotModels.length > 1) content.push(new ImageSlideGalleryModel({ snapshotModels }));

        const row = new DivModel({ className: "row shared-stats" });
        for (const activity of step.getMetric(MetricTypeIds.Activities)) {
            row.content.push(new ActivityCardModel({
                activityType: activity.type,
                name: activity.type,
                duration: new TimeSpanModel({ time: activity.duration / 60 })
            }));
        }

        const steps = step.getMetric(MetricTypeIds.Steps);
        if (steps) row.content.push(new InlineMetricModel({
            name: "Steps", iconClass: ICONS.Steps,
            metricValue: new MetricTextModel({ value: steps.toLocaleString() })
        }));
        const sleep = step.getMetric(MetricTypeIds.Sleep).reduce((sum, log) => sum + log.sleepHours, 0);
        if (sleep) row.content.push(new InlineMetricModel({
            name: "Sleep", iconClass: ICONS.Sleep, metricValue: new TimeSpanModel({ time: sleep })
        }));
        const heartRate = step.getMetric(MetricTypeIds.RestingHeartRate);
        if (heartRate) row.content.push(new InlineMetricModel({
            name: "Resting HR", iconClass: ICONS.RestingHeartRate,
            metricValue: new MetricTextModel({ value: heartRate.toLocaleString(), unit: "bpm" })
        }));
        if (row.content.length) content.push(row);

        const nutritionRow = new DivModel({ className: "row shared-stats" });
        for (const { id, name, unit } of nutrition) {
            const value = Math.round(step.getMetric(id));
            if (value) nutritionRow.content.push(new MetricCardModel({
                name, iconClass: ICONS.None,
                metricValue: new MetricTextModel({ value: value.toLocaleString(), unit })
            }));
        }
        if (nutritionRow.content.length) content.push(nutritionRow);
        if (!content.length) return undefined;
        content.unshift(header);
        return card;
    }

    private openOptions(step: JourneyStep) {
        const menu = new ContextMenuModel({ isOpen: true, items: [] });
        if (this.authService.isLoggedIn()) {
            menu.items.push({
                label: "Shared stats", iconClass: ICONS.SettingsHealth,
                onClick: () => this.publish(fromDateKey(step.date), step, () => this.refresh(), true)
            }, {
                label: "Unpublish Journey Step", iconClass: ICONS.Delete,
                onClick: async () => {
                    try {
                        await this.api.deleteJournalStep(step.date);
                        await this.refresh();
                    } catch {
                        this.showError("Couldn’t unpublish entry");
                    }
                }
            });
        }
        menu.items.push({
            label: "Edit in My Day", iconClass: ICONS.Edit,
            onClick: () => this.pulseApp.openMyDayAtDate(step.date)
        });
        this.pulseApp.openContextMenu(menu);
    }

    async getJourneyStep(date: Date) {
        if (!this.authService.isLoggedIn()) return undefined;
        return (await this.api.getJourneyStep(toDateKey(date)))?.journeyStep;
    }

    private async getAllJourneySteps(date: Date) {
        const dateKey = toDateKey(date);
        if (!this.authService.isLoggedIn()) {
            const user = this.userSession.userData.getUserData();
            const metrics = this.userSession.metrics.resolveMetrics(dateKey,
                MetricTypeIds.Reflection, MetricTypeIds.Snapshots, ...stats.map(stat => stat.id));
            return [JourneyStep.fromJson({
                date: dateKey, userId: this.userSession.userId, userName: user.displayName,
                userProfilePicture: user.profileImage, metrics
            })];
        }

        const steps: JourneyStep[] = [];
        let page = 0;
        while (true) {
            const result = await this.api.getJourneySteps(page, dateKey);
            if (!result) break;
            steps.push(...result.journeySteps.filter(step => step.date === dateKey));
            if (++page >= result.pages) break;
        }
        return steps;
    }

    private showError(title: string) {
        this.pulseApp.journeyDialog.update(new SettingsDialogModel({ title, state: "error" }));
    }

    async publish(date: Date, previous: JourneyStep | undefined, onSaved: () => Promise<void>, statsOnly = false) {
        const dialog = this.pulseApp.journeyDialog;
        const dateKey = toDateKey(date);
        if (!this.authService.isLoggedIn()) {
            dialog.update(new SettingsDialogModel({
                title: "Sign in to publish", message: "Sign in from Me to share your day in Journey."
            }));
            return;
        }

        const loading = new SettingsDialogModel({ title: "Loading shared stats…", state: "busy", dismissLabel: "Cancel" });
        dialog.update(loading);
        try {
            if (!statsOnly && !await this.cloudSyncService.sync(date)) {
                if (dialog.isShowing(loading)) this.showError("Couldn’t sync your day");
                return;
            }
            const metrics = await this.api.getMetrics(dateKey) ?? {};
            if (!dialog.isShowing(loading)) return;

            const selected = new Set<MetricTypeId>();
            const choices: SettingRowModel[] = [];
            for (const { id, name, unit } of stats) {
                const value = this.statValue(metrics, id, unit);
                if (!value) continue;
                if (previous?.metrics[id] != null) selected.add(id);
                choices.push(new SettingRowModel({
                    iconClass: ICONS.Unchecked, labelStr: name, value, isChecked: () => selected.has(id),
                    onClick: () => {
                        if (selected.has(id)) selected.delete(id);
                        else selected.add(id);
                    }
                }));
            }

            const entry = statsOnly ? previous?.metrics : metrics;
            const hasJournal = entry?.Reflection?.trim() || entry?.Snapshots?.length;
            if (!choices.length && !hasJournal) {
                dialog.update(new SettingsDialogModel({ title: "Nothing to share", message: "Add a reflection, photo or stats in My Day." }));
                return;
            }

            const model = new SettingsDialogModel({
                title: "Shared stats",
                message: statsOnly
                    ? "Only checked stats will be shared. Your published reflection and photos stay the same."
                    : "Your reflection, photos and checked stats will be visible to everyone in Journey.",
                choices,
                actions: [new ActionButtonModel({
                    labelStr: statsOnly ? "Save changes" : previous ? "Update" : "Publish",
                    iconClass: ICONS.PublishToServer,
                    onClick: async () => {
                        if (!selected.size && !hasJournal) {
                            dialog.update(new SettingsDialogModel({
                                title: "Choose a stat", message: "This day has no reflection or photos to share.",
                                dismissLabel: "Back", onDismiss: () => dialog.update(model)
                            }));
                            return;
                        }
                        await this.saveEntry(dateKey, [...selected], statsOnly, onSaved);
                    }
                })]
            });
            dialog.update(model);
        } catch {
            if (dialog.isShowing(loading)) this.showError("Couldn’t load shared stats");
        }
    }

    private async saveEntry(dateKey: string, selected: MetricTypeId[], statsOnly: boolean, onSaved: () => Promise<void>) {
        const dialog = this.pulseApp.journeyDialog;
        const saving = new SettingsDialogModel({ state: "busy", title: "Saving…", dismissLabel: "Hide" });
        dialog.update(saving);
        try {
            const saved = await this.api.putJournalStep(dateKey, selected, statsOnly);
            if (!saved) {
                if (dialog.isShowing(saving)) this.showError("Couldn’t save shared stats");
                return;
            }
        } catch {
            if (dialog.isShowing(saving)) this.showError("Couldn’t save shared stats");
            return;
        }
        if (dialog.isShowing(saving)) dialog.close();
        await onSaved();
    }

    private statValue(metrics: Partial<MetricTypes>, id: MetricTypeId, unit: string) {
        if (id === MetricTypeIds.Activities) {
            const activities = metrics.Activities ?? [];
            return activities.length ? getHoursAndMinutesStrFromTime(
                activities.reduce((sum, item) => sum + item.duration, 0) / 60
            ) : "";
        }
        if (id === MetricTypeIds.Sleep) {
            const hours = metrics.Sleep?.reduce((sum, log) => sum + log.sleepHours, 0);
            return hours ? getHoursAndMinutesStrFromTime(hours) : "";
        }
        const value = metrics[id];
        return typeof value === "number" && value ? Math.round(value).toLocaleString() + " " + unit : "";
    }
}
