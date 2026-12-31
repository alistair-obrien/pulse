import { locale, numericInput, t } from "../utils/Language";
import { Clipboard } from "@capacitor/clipboard";
import { type MetricTypeId, type MetricTypes, MetricTypeIds } from "../models/MetricRegistry";

import type { UserSession } from "../UserSession";

// Services
import type { CloudSyncService } from "../services/CloudSyncService";
import type { DeviceMetricsSyncService, DeviceSyncResult } from "../services/DeviceMetricsSyncService";
import type { ExternalAPIMetricsSyncService } from "../services/ExternalAPIMetricsSyncService";
import type { ImageService } from "../services/ImageService";

// Components
import { ActionButtonModel } from "../ui/components/ActionButton";
import { CardModel } from "../ui/components/Card";
import { CardHeaderModel, myDayArt } from "../ui/components/CardHeader";
import { DivModel } from "../ui/components/Div";
import { HeroAreaModel } from "../ui/components/HeroArea";
import { ICONS } from "../ui/components/ICONS";
import { MetricCardModel } from "../ui/components/MetricCard";
import { MetricTextModel } from "../ui/components/MetricText";
import { MyDayHeaderModel } from "../ui/components/MyDayHeader";
import { TimeSpanModel } from "../ui/components/TimeSpan";
import { MyDayScreen, MyDayScreenModel } from "../ui/screens/MyDay";

// Controllers
import type { JourneyController } from "./JourneyController";

// Utils
import { fromDateKey, getHoursAndMinutesStrFromTime, periodKey, periods, periodTitle, previousPeriod, toDateKey, type DateKey, type Period, type ReportPeriod } from "../utils/DateUtils";
import { buildSummary, reportValues, type PeriodSummary, type ReportInput, type DayValues, type ReportReflection, type StatId } from "../models/PeriodSummary";
import { formatReport } from "../ui/components/PeriodReport";
import { entryDate, ReflectionReviewModel } from "../ui/components/ReflectionReview";
import { reportGroups, ReportSectionModel } from "../ui/components/ReportSection";
import { SettingRowModel } from "../ui/components/SettingRow";
import { SettingsDialogModel } from "../ui/components/SettingsDialog";
import { MetricTextInputFieldModel } from "../ui/components/MetricTextInputField";
import { DateRowModel } from "../ui/components/DateRow";
import { PublishButtonModel } from "../ui/components/PublishButton";
import { workoutIcon } from "../ui/components/WORKOUT_ICONS";
import { ActivityCardModel, activityName } from "../ui/components/ActivityCardModel";
import { SnapshotImageModel } from "../ui/components/SnapshotImage";
import { ImageSlideGalleryModel } from "../ui/components/SnapshotImageGallery";
import { ContextMenuModel } from "../ui/components/ContextMenu";
import type { PulseApp } from "../ui/PulseApp";

export class MyDayController {
    private loadId = 0;
    private readonly previews = new WeakMap<UserSession["metrics"], Map<string, PeriodSummary>>();
    model:MyDayScreenModel;
    screen:MyDayScreen;

    private readonly userSession:UserSession;

    // Controllers
    private readonly pulseApp: PulseApp;
    private readonly journeyController: JourneyController;

    // Services
    private readonly cloudMetricsSyncService?: CloudSyncService;
    private readonly deviceMetricsSyncService?: DeviceMetricsSyncService;
    private readonly extAPIMetricsSyncServices: ExternalAPIMetricsSyncService[];
    private readonly imageService: ImageService;

    constructor(
        args: {
            userSession: UserSession,
            
            pulseApp: PulseApp,

            journeyController: JourneyController,
            
            cloudMetricsSyncService?: CloudSyncService,
            deviceMetricsSyncService?: DeviceMetricsSyncService,
            extAPIMetricsSyncServices: ExternalAPIMetricsSyncService[],

            imageService: ImageService;
        }
    ) {
        this.userSession = args.userSession;

        this.pulseApp = args.pulseApp;

        this.journeyController = args.journeyController;

        this.cloudMetricsSyncService = args.cloudMetricsSyncService;
        this.deviceMetricsSyncService = args.deviceMetricsSyncService;
        this.extAPIMetricsSyncServices = args.extAPIMetricsSyncServices;

        this.imageService = args.imageService;

        this.screen = new MyDayScreen();
        this.model = this.buildDefaultModel();
    }

    setSelectedDayMetric<K extends MetricTypeId>(metricTypeId: K, value:MetricTypes[K]) {
        this.userSession.metrics.setUserEditMetric(this.model!.selectedDateKey, metricTypeId, value);         
    }

    getSelectedDayMetric<K extends MetricTypeId>(metricTypeId: K): MetricTypes[K] { 
        return this.userSession.metrics.resolveMetric(this.model!.selectedDateKey, metricTypeId); 
    }

    async loadToday() {
        await this.loadDate(new Date()); // Loads today
    }

    private async loadReport(date: DateKey, period: ReportPeriod, loadId: number, preview: () => void) {
        const metrics = this.userSession.metrics;
        const device = Promise.all([
            this.deviceMetricsSyncService?.readReport?.(previousPeriod(date, period), period).catch(() => null),
            this.deviceMetricsSyncService?.readReport?.(date, period).catch(() => null)
        ]);
        const cloud = await this.cloudMetricsSyncService?.loadReport(date, period).catch(() => null);
        if (this.deviceMetricsSyncService?.readReport) preview();
        const [previous, current] = await device;
        if (loadId !== this.loadId || metrics !== this.userSession.metrics) return;
        const days: Record<DateKey, DayValues> = {};
        const first = previousPeriod(date, period);
        for (const year of new Set([first.slice(0, 4), date.slice(0, 4)])) {
            const history = metrics.resolveMetric(year + "-01-01", "DeviceHistory");
            for (const [key, { workouts, hevyWorkouts, ...values }] of Object.entries(history)) {
                const count = metrics.hevyOnly ? hevyWorkouts : workouts;
                if (count != null) days[key] = { ...values, workouts: count };
                else if (Object.keys(values).length) days[key] = values;
            }
        }
        for (const data of [previous, current]) {
            for (const [key, values] of Object.entries(data ?? {})) {
                days[key] = { ...days[key], ...values };
            }
        }
        const summary = buildSummary(date, period, metrics, cloud ?? undefined, cloud === null, days);
        summary.healthUnavailable = current === null || previous === null;
        return summary;
    }

    async buildModel(date: Date, period: Period = "day") {
        const loadId = ++this.loadId;
        const metrics = this.userSession.metrics;

        // >>> My Day Model Init <<<
        const newDate = date;
        const newDateKey = periodKey(newDate, period);
        try {
            await metrics.load(newDateKey, period);
        } catch {
            if (loadId === this.loadId && metrics === this.userSession.metrics) {
                this.screen.dialog.update(new SettingsDialogModel({
                    title: t("Couldn’t open saved entries"), state: "error",
                    message: t("Pulse couldn’t read local storage. Keep your app data intact and try again."),
                    actions: [new ActionButtonModel({
                        labelStr: t("Try again"), iconClass: ICONS.DeviceSync,
                        onClick: () => {
                            this.screen.dialog.close();
                            void this.loadDate(date, period);
                        }
                    })]
                }));
            }
            return false;
        }
        if (loadId !== this.loadId || metrics !== this.userSession.metrics) return false;

        const today = new Date();
        const minDate = new Date(1970, 0, 1);

        const maxDate = today;

        const model = new MyDayScreenModel({
            contextMenu: new ContextMenuModel({ isOpen: false, items: []}),
            selectedDate: newDate,
            selectedDateKey: newDateKey,
            headerModel: new MyDayHeaderModel({
                dateRowModel: new DateRowModel({
                    date: newDate,
                    minDate: minDate,
                    maxDate: maxDate,
                    period,
                    onPeriodChange: next => this.loadDate(newDate, next),
                    onDateChangeRequest: (date) => {
                        void this.transitionToDate(
                            date,
                            date < newDate ? "right" : "left",
                            period
                        );
                    }
                })
            }),
            heroAreaModel: this.model.heroAreaModel,
            metricSectionCardModels: [],
            myDayActionsModel: new CardModel ({
                content: []
            })
        })

        const navigating = period !== this.model.headerModel.dateRowModel.period ||
            (period !== "day" && newDateKey !== this.model.selectedDateKey);
        const preview = (draftLoaded = false) => {
            if (!navigating || loadId !== this.loadId || metrics !== this.userSession.metrics) return;
            if (draftLoaded && model.metricSectionCardModels.length) return;
            this.model = model;
            model.loading = true;
            if (period !== "day") {
                const cached = this.previews.get(metrics)?.get(period + newDateKey);
                const draft = metrics.resolveMetric(newDateKey, periods[period].reflection);
                if (cached || draftLoaded || draft.text || draft.intention || !this.cloudMetricsSyncService?.isAvailable())
                    this.buildReportCards(period, cached);
            }
            this.screen.update(model);
        };
        preview();

        const [journeyStep, summary] = await Promise.all([
            this.journeyController.getJourneyStep(newDate, period).catch(() => null),
            period !== "day" ? this.loadReport(newDateKey, period, loadId, () => preview(true)) : undefined
        ]);
        if (loadId !== this.loadId || metrics !== this.userSession.metrics) return false;
        const snapshots = summary ? summary.moments : metrics.resolveMetric(newDateKey, MetricTypeIds.Snapshots);
        const published = journeyStep?.published ?? false;
        model.loading = false;
        model.metricSectionCardModels = [];
        model.heroAreaModel = new HeroAreaModel({
            imageUrl: snapshots[0]?.imageUrl || this.imageService.getRandomImageUrl(
                newDate.getFullYear() + newDate.getMonth() + newDate.getDate())
        });
        model.headerModel = new MyDayHeaderModel({
            dateRowModel: model.headerModel.dateRowModel,
            publishButtonModel: new PublishButtonModel({
                published,
                onClick: () => this.journeyController.publish({
                    dateKey: newDateKey,
                    summary,
                    previous: journeyStep ?? undefined,
                    dialog: this.screen.dialog,
                    onSaved: () => this.refreshIfDate(newDate, period)
                })
            })
        });
        this.model = model;

        if (summary) {
            const cache = this.previews.get(metrics) ?? new Map<string, PeriodSummary>();
            cache.set(period + newDateKey, { ...summary, moments: [], reflections: [] });
            // The comparison already contains the previous period’s numbers.
            const previous = previousPeriod(newDateKey, summary.period);
            if (!cache.has(period + previous) && Object.keys(summary.previous).length) {
                cache.set(period + previous, {
                    period: summary.period, reflections: [], months: [], distance: 0,
                    date: previous, values: summary.previous, previous: {}, moments: [],
                    steps: 0, offline: summary.offline, readings: {}
                });
            }
            this.previews.set(metrics, cache);
            this.buildReportCards(summary.period, summary);
            return true;
        }

        // // >>> Publish Button <<<
        // this.model.push(
        //     new ActionButtonModel({
        //         iconClass: ICONS.PublishToServer,
        //         labelStr: "Publish",
        //         onClick: () => this.publish()
        //     })
        // );

        const theme = this.userSession.myDayTheme;
        const illustrated = theme !== "Classic";
        const showIcons = illustrated && this.userSession.metricIcons;
        const metricIcon = (key: string, iconClass: string, enabled = true) => ({
            iconClass: enabled ? iconClass : ICONS.None,
            imageUrl: enabled && illustrated ? `/my-day/icons/${key}.webp` : undefined
        });

        // >>> Reflection Card <<<
        const reflectionsCard = new CardModel({
            content: []
        });
        reflectionsCard.content.push(new CardHeaderModel({
            title: t("Reflections"), iconClass: ICONS.Reflection, imageUrl: myDayArt(theme, "reflections")
        }));
        this.model.metricSectionCardModels.push(reflectionsCard);
        
        const textAreaModel = new MetricTextInputFieldModel({
            placeholderText: t("...what did you achieve today?"),
            getter: () => this.getSelectedDayMetric(MetricTypeIds.Reflection),
            setter: (value: string) => this.setSelectedDayMetric(MetricTypeIds.Reflection, value)
        }

        );
        reflectionsCard.content.push(textAreaModel);

        // >>> Recovery Card <<<
        const recoveryCardModel = new CardModel({
            content: []
        });
        recoveryCardModel.content.push(new CardHeaderModel({
            title: t("Recovery"), iconClass: ICONS.Recovery, imageUrl: myDayArt(theme, "recovery")
        }));

        const recoveryRowModel = new DivModel({ className: "row" });
        recoveryCardModel.content.push(recoveryRowModel);

        // Sleep
        const sleepRecords = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Sleep);
        const totalSleepHours = sleepRecords.reduce( (total, sleep) => total + sleep.sleepHours, 0);
        recoveryRowModel.content.push(new MetricCardModel({ name: t("Total Sleep"), ...metricIcon("sleep", ICONS.Sleep), metricValue: new TimeSpanModel({ time: totalSleepHours }) }));
        
        // Steps
        const steps = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Steps);
        recoveryRowModel.content.push(new MetricCardModel({ name: t("Total Steps"), ...metricIcon("steps", ICONS.Steps), metricValue: new MetricTextModel({ value: steps.toLocaleString(locale) }) }));
        
        // RHR
        const rhr = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.RestingHeartRate);
        recoveryRowModel.content.push(new MetricCardModel({ name: t("Resting HR"), ...metricIcon("restingHeartRate", ICONS.RestingHeartRate), metricValue: new MetricTextModel({ value: rhr.toLocaleString(locale), unit: "bpm" }) }));

        this.model.metricSectionCardModels.push(recoveryCardModel);

        // >>> Nutrition Card <<<
        const nutritionCardModel = new CardModel({
            content: []
        });
        nutritionCardModel.content.push(new CardHeaderModel({
            title: t("Nutrition"), iconClass: ICONS.Nutrition, imageUrl: myDayArt(theme, "nutrition")
        }));
        this.model.metricSectionCardModels.push(nutritionCardModel);
        
        const nutritionRowModel = new DivModel({ className: "row" });
        nutritionCardModel.content.push(nutritionRowModel);

        let calories = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Calories);
        calories = Math.round(calories);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: t("Calories"),
            ...metricIcon("calories", ICONS.Calories, showIcons),
            metricValue: new MetricTextModel({ 
                value: calories.toLocaleString(locale),
                unit: "kcal" 
            }) 
        }));

        let protein = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Protein);
        protein = Math.round(protein);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: t("Protein"),
            ...metricIcon("protein", ICONS.Protein, showIcons),
            metricValue: new MetricTextModel({ 
                value: protein.toLocaleString(locale),
                unit: "g" 
            }) 
        }));

        let carbs = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Carbs);
        carbs = Math.round(carbs);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: t("Carbs"),
            ...metricIcon("carbs", ICONS.Carbs, showIcons),
            metricValue: new MetricTextModel({ 
                value: carbs.toLocaleString(locale),
                unit: "g" 
            }) 
        }));

        let fat = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Fat);
        fat = Math.round(fat);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: t("Fat"),
            ...metricIcon("fat", ICONS.Fat, showIcons),
            metricValue: new MetricTextModel({ 
                value: fat.toLocaleString(locale),
                unit: "g" 
            }) 
        }));

        const body = this.getSelectedDayMetric("BodyMeasurements");
        if (Object.keys(body).length) {
            const row = new DivModel({ className: "daily-activities" });
            for (const [key, value] of Object.entries(body)) {
                const name = key === "weight_kg" ? "Weight" : key === "fat_percent" ? "Body fat" :
                    key.replace(/_cm$/, "").replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());
                const unit = key === "weight_kg" ? "kg" : key === "fat_percent" ? "%" : "cm";
                row.content.push(new MetricCardModel({
                    name: t(name), iconClass: ICONS.None, metricValue: new MetricTextModel({ value: value.toLocaleString(locale), unit })
                }));
            }
            this.model.metricSectionCardModels.push(new CardModel({ content: [
                new CardHeaderModel({ title: t("Measurements"), iconClass: ICONS.Body }), row
            ] }));
        }

        // >>> Activity Card <<<
        const activityCardModel = new CardModel({
            content: []
        });
        activityCardModel.content.push(new CardHeaderModel({
            title: t("Activity"), iconClass: ICONS.Activity, imageUrl: myDayArt(theme, "activity")
        }));
        this.model.metricSectionCardModels.push(activityCardModel);
    
        const activities = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Activities);

        if (activities.length > 0) {
            const activitiesRowModel = new DivModel({
                className: illustrated ? "daily-activities" : "activity-card-container"
            });
            activityCardModel.content.push(activitiesRowModel);

            for (const activity of activities) {
                const duration = new TimeSpanModel({ time: activity.duration / 60 });
                const icon = workoutIcon(activity.type);
                activitiesRowModel.content.push(illustrated ? new MetricCardModel({
                    name: activityName(activity.type),
                    ...metricIcon(icon.key, icon.iconClass, showIcons),
                    metricValue: duration
                }) : new ActivityCardModel({
                    activityType: activity.type,
                    theme: this.userSession.activityTheme,
                    name: activity.type,
                    duration
                }));
            }
        }

        // >>> Snapshot Gallery <<<
        const snapshotsCardModel = new CardModel({
            content: []
        });
        snapshotsCardModel.content.push(new CardHeaderModel({
            title: t("Snapshots"), iconClass: ICONS.Snapshots, imageUrl: myDayArt(theme, "snapshots")
        }));
        this.model.metricSectionCardModels.push(snapshotsCardModel);
        
        const saveSnapshots = async (photos: { imageUrl: string }[]) => {
            if (metrics !== this.userSession.metrics) return;
            try {
                await metrics.setDeviceMetric(newDateKey, "Snapshots", photos);
            } catch {
                this.screen.dialog.update(new SettingsDialogModel({
                    title: t("Couldn’t save snapshots"), state: "error",
                    message: t("Your previous photos are unchanged. Check available device storage and try again.")
                }));
                return;
            }
            await this.refreshIfDate(newDate);
        };

        if (snapshots.length > 0) {

            const snapshotModels = snapshots.map(
                (snapshot, index) => new SnapshotImageModel({
                    imageUrl: snapshot.imageUrl,

                    onContextMenuRequest: () => {
                        this.pulseApp.openContextMenu(
                            new ContextMenuModel({
                                isOpen: true,
                                items: [
                                    {
                                        label: t("Delete Image"),
                                        iconClass: ICONS.Delete,
                                        onClick: async () => {
                                            const photos = [...metrics.resolveMetric(newDateKey, "Snapshots")];
                                            photos.splice(index, 1);
                                            await saveSnapshots(photos);
                                        }
                                    },
                                    {
                                        label: t("Set as Main"),
                                        iconClass: ICONS.LikeFilled,
                                        onClick: async () => {
                                            const photos = [...metrics.resolveMetric(newDateKey, "Snapshots")];
                                            const [photo] = photos.splice(index, 1);
                                            photos.unshift(photo);
                                            await saveSnapshots(photos);
                                        }
                                    },
                                    
                                ],
                            })
                        );
                    }
                })
            );

            const snapshotsContainer = new ImageSlideGalleryModel({
                snapshotModels
            });

            snapshotsCardModel.content.push(snapshotsContainer);
        }

        snapshotsCardModel.content.push(new ActionButtonModel({
            labelStr: t("Add"),
            iconClass: ICONS.ChooseImage,
            onClick: async () => {  
                const image = await this.imageService.selectImage(1024);

                if (!image)
                    return;

                const current = metrics.resolveMetric(newDateKey, "Snapshots");
                await saveSnapshots([...current, { imageUrl: image }]);
            }
        }));

        // >>> Actions <<<
        const actionsRowModel = new DivModel({ className: "row" });
        this.model.myDayActionsModel.content.push(actionsRowModel);

        actionsRowModel.content.push(
            new ActionButtonModel({ 
                iconClass: ICONS.CloudSync, 
                labelStr: t("Cloud Sync"),
                onClick: async () => { 
                    await this.syncFromCloud(this.model.selectedDate); 
                    await this.refresh(); }
            })
        );

        if (this.deviceMetricsSyncService) {
            actionsRowModel.content.push(
                new ActionButtonModel({
                    iconClass: ICONS.DeviceSync,
                    labelStr: t("Device Sync"),
                    onClick: () => this.manualDeviceSync(newDate)
                })            
            );
        }


        // actionsRowModel.content.push(
        //     new ActionButtonModel({
        //         iconClass: ICONS.ExtAPISync,
        //         labelStr: "Ext API Sync",
        //         onClick: async () => { 
        //             await this.syncFromExtAPI(this.model.selectedDate); 
        //             await this.refresh(); }
        //     })
        // );
        
        actionsRowModel.content.push(
            new ActionButtonModel({
                iconClass: ICONS.CopyText,
                labelStr: t("Copy Text"),
                onClick: () => this.copyAsTextToClipboard()
            })
        );
        return true;
    }

    private saveDraft(date: DateKey, period: ReportPeriod, reflection: ReportReflection) {
        this.userSession.metrics.setUserEditMetric(date, periods[period].reflection, reflection);
        this.cloudMetricsSyncService?.scheduleReportSave(date, period);
    }

    private buildReportCards(period: ReportPeriod, summary?: PeriodSummary) {
        const metrics = this.userSession.metrics;
        const date = this.model.selectedDateKey;
        const get = () => metrics.resolveMetric(date, periods[period].reflection);
        const loading = this.model.loading;
        const field = (key: "text" | "intention", placeholderText: string) => new MetricTextInputFieldModel({
            placeholderText,
            getter: () => get()[key],
            setter: value => {
                if (metrics === this.userSession.metrics) this.saveDraft(date, period, { ...get(), [key]: value });
            }
        });
        const title = periodTitle(this.model.selectedDate, period);
        const cards = this.model.metricSectionCardModels;
        cards.push(new CardModel({ content: [
            new CardHeaderModel({ title: t("Reflections"), iconClass: ICONS.Reflection }),
            field("text", t("What do you want to remember about {0}?", title))
        ] }), new CardModel({ content: [
            new CardHeaderModel({ title: t(period === "month" ? "Next month" : period === "quarter" ? "Next quarter" : "Next year"), iconClass: ICONS.Intention }),
            field("intention", t("What would you like to change?"))
        ] }));
        if (!summary || !summary.months.length) return;

        const redraw = () => {
            if (cards !== this.model.metricSectionCardModels || metrics !== this.userSession.metrics) return;
            cards.length = 0;
            this.buildReportCards(period, summary);
            this.screen.update(this.model);
        };
        const report = reportValues(summary, get());
        const cursors = new Map<StatId, (index?: number) => void>();
        const previous = fromDateKey(previousPeriod(date, period));
        const short = (key: DateKey) => fromDateKey(key).toLocaleDateString(locale, { month: "short" });
        const comparison = period === "month" ? t("Compared with {0}", periodTitle(previous, period)) :
            short(date) + " – " + short(summary.months.at(-1)!.date);

        if (!loading && period !== "quarter") this.addReview(summary, redraw);
        for (const group of reportGroups) {
            const header = new DivModel({ className: "month-heading" });
            header.content.push(new CardHeaderModel({ ...group, title: t(group.title) }), new CardHeaderModel({
                title: comparison, iconClass: ICONS.None
            }));
            cards.push(new CardModel({ content: [
                header,
                new ReportSectionModel({
                    group, summary, report, inputs: get().inputs, cursors,
                    onEdit: loading ? undefined : (key, label, unit) => this.editReportInput(summary, key, label, unit, redraw)
                })
            ] }));
        }
        if (loading) return;
        if (period === "quarter") this.addReview(summary, redraw);
        const actions = new CardModel({ content: [] });
        if (summary.offline || summary.healthUnavailable) {
            actions.content.push(new CardHeaderModel({
                title: summary.offline ? t("Offline · Showing available data") : t("Some Health Connect data couldn’t load"),
                iconClass: ICONS.CloudError
            }));
        }
        cards.push(actions);
        actions.content.push(new ActionButtonModel({
            labelStr: t("Copy full report"), iconClass: ICONS.CopyText,
            onClick: async () => {
                const reflection = get();
                const string = formatReport(reportValues(summary, reflection), reflection);
                if (!string) {
                    this.screen.dialog.update(new SettingsDialogModel({ title: t("Nothing to copy yet") }));
                    return;
                }
                try {
                    await Clipboard.write({ string: period === "month" ? string : title + "\n\n" + string });
                    this.screen.dialog.update(new SettingsDialogModel({ title: t("Full report copied"), state: "success" }));
                } catch {
                    this.screen.dialog.update(new SettingsDialogModel({ title: t("Couldn’t copy the report"), state: "error" }));
                }
            }
        }));
    }

    private addReview(summary: PeriodSummary, redraw: () => void) {
        const { date, period, reflections } = summary;
        const metrics = this.userSession.metrics;
        const header = new DivModel({ className: "month-heading" });
        const title = period === "month" ? t("Moments to remember") : period === "year" ? t("Four chapters") : t("Monthly reflections");
        header.content.push(new CardHeaderModel({
            title, iconClass: period === "quarter" ? ICONS.Reflection : ICONS.Snapshots
        }));
        let entries = reflections;
        if (period === "month") {
            if (!reflections.length) return;
            const dates = metrics.resolveMetric(date, "MonthlyReflection").momentDates ?? [];
            entries = reflections.filter(entry => dates.includes(entry.date));
            header.content.push(new ActionButtonModel({
                labelStr: t("Choose days"), iconClass: ICONS.EditTextField,
                onClick: () => this.chooseDays(summary, redraw)
            }));
        } else if (period === "year") {
            header.content.push(new CardHeaderModel({ title: t("Quarterly reflections"), iconClass: ICONS.None }));
        }
        const target = period === "month" ? "day" : period === "quarter" ? "month" : "quarter";
        this.model.metricSectionCardModels.push(new CardModel({ content: [
            header,
            new ReflectionReviewModel({
                entries, period, onOpen: key => this.pulseApp.openMyDayAtDate(key, target)
            })
        ] }));
    }

    private chooseDays(summary: PeriodSummary, redraw: () => void) {
        const { date, reflections } = summary;
        const metrics = this.userSession.metrics;
        const get = () => metrics.resolveMetric(date, "MonthlyReflection");
        const selected = new Set(get().momentDates);
        const dialog = this.screen.dialog;
        dialog.update(new SettingsDialogModel({
            title: t("Choose days"),
            message: t("Pick the daily entries you want to revisit this month. Your picks stay out of Journey."),
            choices: reflections.map(entry => new SettingRowModel({
                labelStr: entryDate(entry.date, "month"), description: entry.text || t("Snapshots"),
                imageUrl: entry.imageUrl, iconClass: ICONS.Unchecked,
                isChecked: () => selected.has(entry.date),
                onClick: () => {
                    if (!selected.delete(entry.date)) selected.add(entry.date);
                }
            })),
            actions: [new ActionButtonModel({
                labelStr: t("Done"), iconClass: ICONS.Success,
                onClick: () => {
                    dialog.close();
                    if (metrics !== this.userSession.metrics) return;
                    this.saveDraft(date, "month", { ...get(), momentDates: [...selected].sort() });
                    redraw();
                }
            })]
        }));
    }

    private editReportInput(summary: PeriodSummary, key: ReportInput, label: string, unit: string, onApply: () => void) {
        const metrics = this.userSession.metrics;
        const dialog = this.screen.dialog;
        const get = () => metrics.resolveMetric(summary.date, periods[summary.period].reflection);
        const field = { type: "decimal" as const, value: String(get().inputs?.[key] ?? "") };
        const edit = new SettingsDialogModel({
            title: unit ? label + " (" + unit + ")" : label,
            message: t("Only for this period. Clear the field to remove your entry."),
            field,
            actions: [new ActionButtonModel({
                labelStr: t("Apply"), iconClass: ICONS.Success,
                onClick: () => {
                    if (metrics !== this.userSession.metrics) return;
                    const raw = numericInput(field.value);
                    const value = Number(raw);
                    if (raw && (!Number.isFinite(value) || value <= 0 || (key === "bodyFat" && value > 100))) {
                        dialog.update(new SettingsDialogModel({
                            title: key === "bodyFat" ? t("Enter a percentage up to 100") : t("Enter a positive number"),
                            state: "error", dismissLabel: t("Try again"), onDismiss: () => dialog.update(edit)
                        }));
                        return;
                    }
                    const reflection = get();
                    const inputs = { ...reflection.inputs };
                    if (raw) inputs[key] = value;
                    else delete inputs[key];
                    this.saveDraft(summary.date, summary.period, { ...reflection, inputs });
                    dialog.close();
                    onApply();
                }
            })]
        });
        dialog.update(edit);
    }

    async loadDate(date: Date, period: Period = "day") {
        // Build and display immediately using whatever data is currently available
        if (!await this.buildModel(date, period)) return;
        this.screen.update(this.model);
        if (period !== "day") return;

        // An in-flight daily sync must not replace the selected report.
        const loadId = this.loadId;
        const metrics = this.userSession.metrics;
        void Promise.allSettled([this.syncFromDevice(date), this.syncFromExtAPI(date)]).then(async () => {
            // Wait for this visit's readings before uploading the device cache.
            if (metrics !== this.userSession.metrics || this.loadId !== loadId) return;
            await this.syncFromCloud(date);
            if (this.loadId === loadId && metrics === this.userSession.metrics) await this.refreshIfDate(date);
        });
    }

    async reload() {
        if (!this.deviceMetricsSyncService) return this.refresh();
        const { date, period } = this.model.headerModel.dateRowModel;
        await this.loadDate(date, period);
    }

    private async refreshIfDate(date: Date, period: Period = "day") {
        // Don't let an old request overwrite a newer selected date
        if (this.model.headerModel.dateRowModel.period !== period || toDateKey(this.model.selectedDate) !== toDateKey(date))
            return;

        await this.refresh();
    }

    // let animating:boolean  = false
    async transitionToDate(date: Date, direction: "left" | "right", period: Period = "day") {

        void direction;
        
        await this.loadDate(date, period);
    }

    async refresh() {
        if (await this.buildModel(this.model.selectedDate, this.model.headerModel.dateRowModel.period))
            this.screen.update(this.model);
    }

    async syncFromCloud(date:Date) {
        if (this.cloudMetricsSyncService?.isAvailable()) { 
            await this.cloudMetricsSyncService.sync(date);
        }
    }

    async syncFromDevice(date: Date, manual = false) {
        return this.deviceMetricsSyncService?.sync(date, manual);
    }

    private async manualDeviceSync(date: Date) {
        const metrics = this.userSession.metrics;
        const dialog = this.screen.dialog;
        const progress = new SettingsDialogModel({
            title: t("Syncing device data…"), state: "busy", dismissLabel: t("Hide")
        });
        dialog.update(progress);
        const result = await this.syncFromDevice(date, true).catch((error): DeviceSyncResult => ({
            failed: [], error: { stage: "process", code: error instanceof TypeError ? "JS_TYPE_ERROR" : "SYNC_FAILED" }
        }));
        if (metrics !== this.userSession.metrics) {
            if (dialog.isShowing(progress)) dialog.close();
            return;
        }
        await this.refreshIfDate(date);
        if (!dialog.isShowing(progress)) return;
        const openHealthConnect = () => new ActionButtonModel({
            labelStr: t("Open Health Connect"), iconClass: ICONS.SettingsHealth,
            onClick: async () => {
                dialog.close();
                try {
                    await this.deviceMetricsSyncService?.configure();
                } catch {
                    dialog.update(new SettingsDialogModel({
                        title: t("Couldn’t open Health Connect"), state: "error",
                        message: t("Open Health Connect from Android settings and try again.")
                    }));
                }
            }
        });
        if (!result || result.error) {
            const { stage, code } = result?.error ?? { stage: "process", code: "NO_RESULT" };
            const details = import.meta.env.VITE_ENVIRONMENT === "development" ? ` (${code})` : "";
            const title = {
                availability: t("Health Connect is unavailable"),
                process: t("Couldn’t process device data"),
                save: t("Couldn’t save device data")
            };
            const message = {
                availability: code === "UPDATE_REQUIRED"
                    ? t("Check that Health Connect is installed, enabled and up to date, then try again.")
                    : t("Health Connect isn’t available on this device. Pulse will check again on your next sync."),
                process: t("Pulse couldn’t finish importing the selected day. Previous values may still be shown."),
                save: code === "LOCAL_STORAGE_FULL"
                    ? t("Pulse’s local storage is full. Some readings may not be saved.")
                    : t("Pulse couldn’t save all readings for the selected day on this device.")
            };
            dialog.update(new SettingsDialogModel({
                title: title[stage], state: "error", message: message[stage] + details
            }));
            return;
        }
        if (result.permissionError) {
            const limited = result.permissionError === "RATE_LIMITED";
            const details = import.meta.env.VITE_ENVIRONMENT === "development" ? ` (${result.permissionError})` : "";
            dialog.update(new SettingsDialogModel({
                title: limited ? t("Health Connect has paused reads") : t("Couldn’t reach Health Connect"),
                state: "error",
                message: (limited ? t("Wait before syncing again.") :
                    t("Open Health Connect, then return to Pulse and try again.")) +
                    " " + t("Your saved readings haven’t changed.") + details,
                actions: limited ? [] : [openHealthConnect()]
            }));
            return;
        }
        if (!result.failed.length && !result.activity) {
            dialog.close();
            return;
        }
        const messages: string[] = [];
        const actions: ActionButtonModel[] = [];
        const day = (d: Date) => d.toLocaleDateString(locale, { day: "numeric", month: "short" });
        if (result.failed.length) {
            const permissions = result.permissions;
            const denied = result.failed.filter(item => item.reason === "access").map(item => t(item.name[0].toUpperCase() + item.name.slice(1)));
            if (denied.length) {
                messages.push(t("In Health Connect, go to App permissions → Pulse and check read access for these metrics.") + " " +
                    denied.join(", ") + ".");
                actions.push(openHealthConnect());
            }
            if (result.failed.some(item => item.reason === "limit"))
                messages.push(t("Health Connect has paused reads. Wait before trying again."));
            if (result.failed.some(item => item.reason === "busy"))
                messages.push(t("Health Connect is syncing. Try again when it finishes."));
            if (permissions) {
                messages.push(`${day(date)} · Android API ${permissions.androidApi} · ${5 - permissions.missingDaily.length}/5 read permissions enabled.`);
                const codes = new Set(result.failed.map(item => item.code));
                for (const code of codes) {
                    const names = result.failed.filter(item => item.code === code).map(item => t(item.name[0].toUpperCase() + item.name.slice(1)));
                    messages.push(`${code} (${names.length === 5 ? t("all five reads") : names.join(", ")}).`);
                }
            } else {
                const other = result.failed.filter(item => item.reason === "unknown");
                if (other.length) messages.push(t("Couldn’t refresh these metrics.") + " " + other.map(item => t(item.name[0].toUpperCase() + item.name.slice(1))).join(", ") + ".");
            }
            messages.push(t("Previous values may still be shown."));
        }
        if (result.activity) {
            const { sessions, hevy } = result.activity;
            const groups = metrics.resolveMetric(toDateKey(date), MetricTypeIds.Activities).length;
            messages.push(`Health Connect returned ${sessions} ${sessions === 1 ? "session" : "sessions"} for ${day(date)} (${hevy} from Hevy). Pulse has ${groups} activity ${groups === 1 ? "group" : "groups"}.`);
        }
        const failed = result.failed.length > 0;
        dialog.update(new SettingsDialogModel({
            title: failed ? t("Couldn’t sync all device data") : t("Device sync complete"),
            state: failed ? "error" : "success",
            message: messages.join(" "), actions
        }));
    }

    async syncFromExtAPI(date:Date) {
        let syncedAPICount = 0;

        await Promise.all(
            this.extAPIMetricsSyncServices.map(async element => {
                if (element.isAvailable()) {
                    await element.sync(date);
                    syncedAPICount++;
                }
            })
        );

        return syncedAPICount;
    }

    async copyAsTextToClipboard() {

        const sleepRecords = this.getSelectedDayMetric(MetricTypeIds.Sleep);
        const totalSleepHours = sleepRecords.reduce(
            (total, sleep) => total + sleep.sleepHours,
            0
        );
        const sleepText = getHoursAndMinutesStrFromTime(totalSleepHours);

        const calories = Math.round(this.getSelectedDayMetric(MetricTypeIds.Nutrition_Calories));
        const protein = Math.round(this.getSelectedDayMetric(MetricTypeIds.Nutrition_Protein));
        const carbs = Math.round(this.getSelectedDayMetric(MetricTypeIds.Nutrition_Carbs));
        const fat = Math.round(this.getSelectedDayMetric(MetricTypeIds.Nutrition_Fat));
        const nutritionNotes = this.getSelectedDayMetric(MetricTypeIds.Nutrition_Notes);

        const reflectionNotes = this.getSelectedDayMetric(MetricTypeIds.Reflection);

        let dailyJournaltext = [];

        // https://hevy.com/workout/FNNqHdwBvc0
        dailyJournaltext.push("😪 " + t("Sleep"));
        dailyJournaltext.push(sleepText);             // 7h 30m
        dailyJournaltext.push(``);
        dailyJournaltext.push("🥩 " + t("Food"));
        dailyJournaltext.push(calories.toLocaleString(locale) + " " + t("Calories")) // 2584 calories
        dailyJournaltext.push(protein.toLocaleString(locale) + "g " + t("Protein"))  // 184g protein
        dailyJournaltext.push(carbs.toLocaleString(locale) + "g " + t("Carbs"))      // 289g carbs
        dailyJournaltext.push(fat.toLocaleString(locale) + "g " + t("Fat"))          // 77g fat
        nutritionNotes && dailyJournaltext.push(nutritionNotes);
        dailyJournaltext.push(``);
        dailyJournaltext.push("💪 " + t("Workout"));
        reflectionNotes && dailyJournaltext.push(reflectionNotes);

        await Clipboard.write({
            string: dailyJournaltext.join('\n')
        });
    }
    // // Maybe later a cooler animation
    // async myDayPressed(this: GlobalEventHandlers) {
    //     if (!isToday(selectedDate))
    //         await transitionToDate(new Date(), "left")
    // }

    buildDefaultModel(): MyDayScreenModel {

        const newDate = new Date();
        const newDateKey = toDateKey(newDate);

        return new MyDayScreenModel({

            contextMenu: new ContextMenuModel({ isOpen: true, items: []}),
            selectedDate: newDate,
            selectedDateKey: newDateKey,
            headerModel: new MyDayHeaderModel({
                publishButtonModel: new PublishButtonModel({
                    published: false,
                    onClick: () => null
                }),
                dateRowModel: new DateRowModel({
                    date: newDate,
                    minDate: newDate,
                    maxDate: newDate,
                    onDateChangeRequest: () => null
                })
            }),
            heroAreaModel: new HeroAreaModel({
                imageUrl: ""
            }),
            metricSectionCardModels: [],
            myDayActionsModel: new CardModel ({
                content: []
            })
        })
    }
}
