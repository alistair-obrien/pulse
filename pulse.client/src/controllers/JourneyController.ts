import { language, locale, t } from "../utils/Language";
import type { API } from "../api/API";
import { MetricTypeIds, type MetricTypeId, type MetricTypes } from "../models/MetricRegistry";
import { JourneyStep } from "../models/JourneyStep";
import type { AuthService } from "../services/AuthService";
import type { CloudSyncService } from "../services/CloudSyncService";
import { fromDateKey, getHoursAndMinutesStrFromTime, periodKey, periods, periodTitle, toDateKey, type DateKey, type Period } from "../utils/DateUtils";
import { reportValues, reflectionText, type PeriodSummary, type ReportStats } from "../models/PeriodSummary";
import { formatStat, PeriodReportModel, reportSections } from "../ui/components/PeriodReport";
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
import { type SettingsDialog, SettingsDialogModel } from "../ui/components/SettingsDialog";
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

interface PublishArgs {
    dateKey: DateKey;
    summary?: PeriodSummary;
    previous?: JourneyStep;
    dialog: SettingsDialog;
    statsOnly?: boolean;
    onSaved: () => Promise<void>;
}

export class JourneyController {
    model: JourneyScreenModel;
    readonly screen = new JourneyScreen();
    private steps?: JourneyStep[];
    private readonly pendingLikes = new Set<number>();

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

    private buildModel(date: Date, period: Period = "day") {
        const today = new Date();
        const minDate = new Date(1970, 0, 1);

        return new JourneyScreenModel({
            heroAreaModel: new HeroAreaModel({ imageUrl: landscape }),
            dateRowModel: new DateRowModel({
                date, minDate, maxDate: today, period,
                onDateChangeRequest: next => this.refresh(next, period),
                onPeriodChange: next => this.refresh(date, next)
            }),
            group: new JourneyStepGroupModel({ label: t("Loading…") }),
            onlyMe: this.model?.onlyMe ?? false,
            onFilterChange: onlyMe => {
                this.model.onlyMe = onlyMe;
                if (this.steps) this.model.group = this.buildGroup(this.steps);
                this.screen.update(this.model);
            }
        });
    }

    async refresh(date = this.model.dateRowModel.date, period = this.model.dateRowModel.period) {
        const model = this.buildModel(date, period);
        this.steps = undefined;
        this.model = model;
        this.screen.update(model);
        try {
            const steps = await this.getAllJourneySteps(date, period);
            if (model !== this.model) return;

            this.steps = steps;
            model.group = this.buildGroup(steps);
        } catch {
            if (model !== this.model) return;
            this.steps = undefined;
            model.group.label = t("Couldn’t load Journey");
        }
        this.screen.update(model);
    }

    private buildGroup(steps: JourneyStep[]) {
        const group = new JourneyStepGroupModel({ label: t("Reflections") + " · 0" });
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
            const { date, period } = this.model.dateRowModel;
            const empty = new JourneyStepCardModel();
            const title = this.model.onlyMe && this.authService.isLoggedIn()
                ? t("You haven’t shared anything for this period.") : t("No entries for this period.");
            empty.card.content.push(
                new CardHeaderModel({ title, iconClass: ICONS.Reflection }),
                new ActionButtonModel({
                    labelStr: t("Write a reflection in My Day"), iconClass: ICONS.Edit,
                    onClick: () => this.pulseApp.openMyDayAtDate(toDateKey(date), period)
                })
            );
            group.journeyStepCards.push(empty);
        } else if (count === reflections) {
            group.label = language === "en" ? (count === 1 ? "1 reflection" : count + " reflections") : t("Reflections") + " · " + count;
        } else {
            group.label = language === "en" ? (count === 1 ? "1 entry" : count + " entries") : t("Entries") + " · " + count;
        }
        return group;
    }

    private likeButton(step: JourneyStep) {
        return new ActionButtonModel({
            iconClass: step.liked ? ICONS.LikeFilled : ICONS.Like,
            labelStr: step.likesCount.toLocaleString(locale),
            onClick: () => this.toggleLike(step)
        });
    }

    private setLiked(step: JourneyStep, liked: boolean) {
        if (step.liked === liked) return;
        step.liked = liked;
        step.likesCount += liked ? 1 : -1;
        const card = this.model.group.journeyStepCards.find(card => card.stepId === step.id);
        if (card) {
            card.like = this.likeButton(step);
            this.screen.group.updateLike(card);
        }
    }

    private async toggleLike(step: JourneyStep) {
        if (this.pendingLikes.has(step.id)) return;
        this.pendingLikes.add(step.id);
        const previous = step.liked;
        this.setLiked(step, !previous);
        try {
            const result = await this.api.likeJourneyStep(step.id);
            if (this.steps?.includes(step)) this.setLiked(step, result.liked);
        } catch {
            if (this.steps?.includes(step)) {
                this.setLiked(step, previous);
                this.screen.showError(t("Couldn’t update like"));
            }
        } finally {
            this.pendingLikes.delete(step.id);
        }
    }

    private buildCard(step: JourneyStep, mine: boolean) {
        const card = new JourneyStepCardModel();
        const content = card.card.content;
        card.stepId = step.id;
        card.profile = new CardIdHeaderModel({
            userName: (step.userName || t("Pulse user")) + (mine ? " (" + t("You") + ")" : ""),
            userImage: new ProfileThumbnailModel({ imageUrl: step.userProfilePicture })
        });
        if (this.authService.isLoggedIn()) card.like = this.likeButton(step);
        if (mine) {
            card.options = new ActionButtonModel({
                iconClass: ICONS.Options, labelStr: "",
                onClick: () => this.openOptions(step)
            });
        }

        const text = step.getMetric(MetricTypeIds.Reflection);
        if (text.trim()) content.push(new ReflectionTextModel({ text }));

        const snapshotModels = step.getMetric(MetricTypeIds.Snapshots)
            .filter(snapshot => snapshot.imageUrl)
            .map(snapshot => new SnapshotImageModel({ imageUrl: snapshot.imageUrl }));
        if (snapshotModels.length === 1) content.push(snapshotModels[0]);
        if (snapshotModels.length > 1) content.push(new ImageSlideGalleryModel({ snapshotModels }));

        const report = step.metrics.Report ?? step.metrics.MonthlyReport;
        if (this.model.dateRowModel.period !== "day" && report) {
            content.push(new PeriodReportModel({ report }));
        }

        const row = new DivModel({ className: "row shared-stats" });
        for (const activity of step.getMetric(MetricTypeIds.Activities)) {
            row.content.push(new ActivityCardModel({
                activityType: activity.type,
                theme: this.userSession.activityTheme,
                name: activity.type,
                duration: new TimeSpanModel({ time: activity.duration / 60 })
            }));
        }

        const steps = step.getMetric(MetricTypeIds.Steps);
        if (steps) row.content.push(new InlineMetricModel({
            name: this.model.dateRowModel.period !== "day" ? t("Total steps") : t("Steps"), iconClass: ICONS.Steps,
            metricValue: new MetricTextModel({ value: steps.toLocaleString(locale) })
        }));
        const averageSleep = step.getMetric(MetricTypeIds.AverageSleep);
        if (averageSleep) row.content.push(new InlineMetricModel({
            name: t("Avg. sleep"), iconClass: ICONS.Sleep, metricValue: new TimeSpanModel({ time: averageSleep })
        }));
        const workouts = step.getMetric(MetricTypeIds.WorkoutCount);
        if (workouts) row.content.push(new InlineMetricModel({
            name: t("Workouts"), iconClass: ICONS.Activity, metricValue: new MetricTextModel({ value: String(workouts) })
        }));
        const sleep = step.getMetric(MetricTypeIds.Sleep).reduce((sum, log) => sum + log.sleepHours, 0);
        if (sleep) row.content.push(new InlineMetricModel({
            name: t("Sleep"), iconClass: ICONS.Sleep, metricValue: new TimeSpanModel({ time: sleep })
        }));
        const heartRate = step.getMetric(MetricTypeIds.RestingHeartRate);
        if (heartRate) row.content.push(new InlineMetricModel({
            name: t("Resting HR"), iconClass: ICONS.RestingHeartRate,
            metricValue: new MetricTextModel({ value: heartRate.toLocaleString(locale), unit: "bpm" })
        }));
        if (row.content.length) content.push(row);

        const nutritionRow = new DivModel({ className: "row shared-stats" });
        for (const { id, name, unit } of nutrition) {
            const value = Math.round(step.getMetric(id));
            if (value) nutritionRow.content.push(new MetricCardModel({
                name: t(name), iconClass: ICONS.None,
                metricValue: new MetricTextModel({ value: value.toLocaleString(locale), unit })
            }));
        }
        if (nutritionRow.content.length) content.push(nutritionRow);
        if (!content.length) return undefined;
        return card;
    }

    private openOptions(step: JourneyStep) {
        const { period, date } = this.model.dateRowModel;
        const menu = new ContextMenuModel({ isOpen: true, items: [] });
        if (this.authService.isLoggedIn()) {
            if (period === "day") menu.items.push({
                label: t("Shared stats"), iconClass: ICONS.SettingsHealth,
                onClick: () => this.publish({
                    dateKey: step.date,
                    previous: step,
                    dialog: this.screen.dialog,
                    statsOnly: true,
                    onSaved: () => this.refresh()
                })
            });
            menu.items.push({
                label: t("Unpublish Journey Step"), iconClass: ICONS.Delete,
                onClick: async () => {
                    try {
                        await this.api.deleteJournalStep(step.date, period);
                        await this.refresh();
                    } catch {
                        if (this.steps?.includes(step)) this.screen.showError(t("Couldn’t unpublish entry"));
                    }
                }
            });
        }
        menu.items.push({
            label: t("Edit in My Day"), iconClass: ICONS.Edit,
            onClick: () => this.pulseApp.openMyDayAtDate(toDateKey(date), period)
        });
        this.pulseApp.openContextMenu(menu);
    }

    async getJourneyStep(date: Date, period: Period = "day") {
        if (!this.authService.isLoggedIn()) return undefined;
        return (await this.api.getJourneyStep(periodKey(date, period), period))?.journeyStep;
    }

    private async getAllJourneySteps(date: Date, period: Period) {
        const dateKey = periodKey(date, period);
        if (!this.authService.isLoggedIn()) {
            const repository = this.userSession.metrics;
            await repository.load(dateKey);
            if (repository !== this.userSession.metrics) return [];
            const user = this.userSession.userData.getUserData();
            const metrics = period !== "day" ? {
                Reflection: reflectionText(this.userSession.metrics.resolveMetric(dateKey, periods[period].reflection))
            } : this.localMetrics(dateKey);
            return [JourneyStep.fromJson({
                date: dateKey, userId: this.userSession.userId, userName: user.displayName,
                userProfilePicture: user.profileImage, metrics
            })];
        }

        const steps: JourneyStep[] = [];
        let page = 0;
        while (true) {
            const result = await this.api.getJourneySteps(page, dateKey, period);
            if (!result) break;
            steps.push(...result.journeySteps.filter(step => step.date === dateKey));
            if (++page >= result.pages) break;
        }
        return steps;
    }

    private localMetrics(dateKey: DateKey) {
        return this.userSession.metrics.resolveMetrics(dateKey,
            MetricTypeIds.Reflection, MetricTypeIds.Snapshots, ...stats.map(stat => stat.id));
    }

    async publish(args: PublishArgs) {
        const { dateKey, dialog, previous, statsOnly } = args;
        if (!this.authService.isLoggedIn()) {
            dialog.update(new SettingsDialogModel({
                title: t("Sign in to publish"), message: t("Sign in from Me to share your reflection in Journey.")
            }));
            return;
        }

        if (args.summary) return this.publishReport(args, args.summary);

        let metrics: Partial<MetricTypes>;
        if (statsOnly) {
            const loading = new SettingsDialogModel({ title: t("Loading shared stats…"), state: "busy", dismissLabel: t("Cancel") });
            dialog.update(loading);
            try {
                metrics = await this.api.getMetrics(dateKey) ?? {};
            } catch {
                if (dialog.isShowing(loading)) {
                    dialog.update(new SettingsDialogModel({ title: t("Couldn’t load shared stats"), state: "error" }));
                }
                return;
            }
            if (!dialog.isShowing(loading)) return;
        } else {
            metrics = this.localMetrics(dateKey);
        }

        const selected = new Set<MetricTypeId>();
        const choices: SettingRowModel[] = [];
        for (const { id, name, unit } of stats) {
            const value = this.statValue(metrics, id, unit);
            if (!value) continue;
            if (previous?.metrics[id] != null) selected.add(id);
            choices.push(new SettingRowModel({
                iconClass: ICONS.Unchecked, labelStr: t(name), value, isChecked: () => selected.has(id),
                onClick: () => {
                    if (selected.has(id)) selected.delete(id);
                    else selected.add(id);
                }
            }));
        }

        const entry = statsOnly ? previous?.metrics : metrics;
        const hasJournal = entry?.Reflection?.trim() || entry?.Snapshots?.length;
        if (!choices.length && !hasJournal) {
            dialog.update(new SettingsDialogModel({ title: t("Nothing to share"), message: t("Add a reflection, photo or stats in My Day.") }));
            return;
        }

        const model = new SettingsDialogModel({
            title: t("Shared stats"),
            message: statsOnly
                ? t("Only checked stats will be shared. Your published reflection and photos stay the same.")
                : t("Your reflection, photos and checked stats will be visible to everyone in Journey."),
            choices,
            actions: [new ActionButtonModel({
                labelStr: statsOnly ? t("Save changes") : previous ? t("Update") : t("Publish"),
                iconClass: ICONS.PublishToServer,
                onClick: async () => {
                    if (!selected.size && !hasJournal) {
                        dialog.update(new SettingsDialogModel({
                            title: t("Choose a stat"), message: t("This day has no reflection or photos to share."),
                            dismissLabel: t("Back"), onDismiss: () => dialog.update(model)
                        }));
                        return;
                    }
                    await this.saveDailyEntry(args, [...selected]);
                }
            })]
        });
        dialog.update(model);
    }

    private publishReport(args: PublishArgs, summary: PeriodSummary) {
        const { period } = summary;
        const { dateKey, previous, dialog } = args;
        const reflection = this.userSession.metrics.resolveMetric(dateKey, periods[period].reflection);
        if (!reflection.text.trim()) {
            dialog.update(new SettingsDialogModel({ title: t("Write a reflection for this period first.") }));
            return;
        }

        const choices: SettingRowModel[] = [];
        const selected = new Set<string>();
        const choice = (key: string, labelStr: string, value: string, checked: boolean, imageUrl?: string) => {
            if (checked) selected.add(key);
            choices.push(new SettingRowModel({
                labelStr, value, imageUrl, iconClass: ICONS.Unchecked, isChecked: () => selected.has(key),
                onClick: () => {
                    if (selected.has(key)) selected.delete(key);
                    else selected.add(key);
                }
            }));
        };
        if (reflection.intention.trim()) {
            choice("intention", t("Next cycle changes"), "", !!previous?.metrics.Reflection?.includes("\n\nNext cycle changes\n"));
        }
        const report = reportValues(summary, reflection);
        const shared = previous?.metrics.Report ?? previous?.metrics.MonthlyReport;
        for (const section of reportSections) {
            for (const stat of section.stats) {
                const entry = report[stat.id];
                if (!entry) continue;
                const checked = !!shared?.[stat.id] || (stat.id === "sleep" && !!previous?.metrics.AverageSleep)
                    || (stat.id === "workouts" && !!previous?.metrics.WorkoutCount);
                choice(stat.id, t(stat.label), formatStat(stat, entry.value), checked);
            }
        }
        if (summary.steps) choice("Steps", t("Total steps"), summary.steps.toLocaleString(locale), !!previous?.metrics.Steps);
        if (Object.values(report).some(entry => entry.change != null)) {
            choice("changes", t("Include changes since the previous period"), "", Object.values(shared ?? {}).some(entry => entry.change != null));
        }
        if (Object.values(report).some(entry => entry.goal != null)) {
            choice("goals", t("Include nutrition goals"), "", Object.values(shared ?? {}).some(entry => entry.goal != null));
        }
        const photos = previous?.getMetric(MetricTypeIds.Snapshots) ?? [];
        const numbers = new Map<DateKey, number>();
        summary.moments.forEach((moment, index) => {
            const date = fromDateKey(moment.date).toLocaleDateString(locale, { day: "numeric", month: "short" });
            const number = (numbers.get(moment.date) ?? 0) + 1;
            numbers.set(moment.date, number);
            choice(String(index), t("Photo") + " · " + date, "#" + number,
                photos.some(photo => photo.imageUrl === moment.imageUrl), moment.imageUrl);
        });

        dialog.update(new SettingsDialogModel({
            title: t("Share {0}?", periodTitle(fromDateKey(dateKey), period)),
            message: t("Everyone in Journey will see your reflection and only the extras you select. Changes and goals apply to selected stats."),
            choices,
            actions: [new ActionButtonModel({
                labelStr: previous ? t("Update") : t("Publish"), iconClass: ICONS.PublishToServer,
                onClick: () => this.saveEntry(args, async () => {
                    await this.cloudSyncService.saveReport(dateKey, period, reflection);
                    const selectedReport: ReportStats = {};
                    for (const id of Object.keys(report) as (keyof ReportStats)[]) {
                        const entry = report[id];
                        if (!entry || !selected.has(id)) continue;
                        selectedReport[id] = {
                            value: entry.value,
                            change: selected.has("changes") ? entry.change : undefined,
                            goal: selected.has("goals") ? entry.goal : undefined
                        };
                    }
                    return this.api.putReportJourneyStep(dateKey, period, {
                        Reflection: reflectionText(reflection, selected.has("intention")),
                        Snapshots: summary.moments.filter((_, i) => selected.has(String(i))).map(({ imageUrl }) => ({ imageUrl })),
                        Steps: selected.has("Steps") ? summary.steps : undefined,
                        Report: selectedReport
                    });
                })
            })]
        }));
    }

    private async saveDailyEntry(args: PublishArgs, selected: MetricTypeId[]) {
        const { dateKey, statsOnly = false } = args;
        return this.saveEntry(args, async () => {
            if (!statsOnly) {
                await this.cloudSyncService.uploadMetrics(dateKey, [
                    MetricTypeIds.Reflection, MetricTypeIds.Snapshots, ...selected
                ]);
            }
            return this.api.putJournalStep(dateKey, selected, statsOnly);
        });
    }

    private async saveEntry(args: PublishArgs, save: () => Promise<unknown>) {
        const { dialog } = args;
        const saving = new SettingsDialogModel({ state: "busy", title: t("Saving…"), dismissLabel: t("Hide") });
        dialog.update(saving);
        try {
            const saved = await save();
            if (!saved) throw new Error("Journey entry was not saved");
        } catch {
            if (dialog.isShowing(saving)) {
                dialog.update(new SettingsDialogModel({ title: t("Couldn’t save Journey entry"), state: "error" }));
            }
            return;
        }
        if (dialog.isShowing(saving)) dialog.close();
        await args.onSaved();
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
        return typeof value === "number" && value ? Math.round(value).toLocaleString(locale) + " " + unit : "";
    }
}
