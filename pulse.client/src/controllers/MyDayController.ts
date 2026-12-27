import { Clipboard } from "@capacitor/clipboard";
import { type MetricTypeId, type MetricTypes, MetricTypeIds } from "../models/MetricRegistry";

import type { UserSession } from "../UserSession";

// Services
import type { CloudSyncService } from "../services/CloudSyncService";
import type { DeviceMetricsSyncService } from "../services/DeviceMetricsSyncService";
import type { ExternalAPIMetricsSyncService } from "../services/ExternalAPIMetricsSyncService";
import type { ImageService } from "../services/ImageService";

// Components
import { ActionButtonModel } from "../ui/components/ActionButton";
import { CardModel } from "../ui/components/Card";
import { CardHeaderModel } from "../ui/components/CardHeader";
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
import { buildSummary, reportValues, type PeriodSummary, type ReportInput, type DayValues } from "../models/PeriodSummary";
import { formatReport, PeriodReportModel } from "../ui/components/PeriodReport";
import { ReflectionReviewModel } from "../ui/components/ReflectionReview";
import { MonthMomentsModel } from "../ui/components/MonthMoments";
import { SettingsDialogModel } from "../ui/components/SettingsDialog";
import { MetricTextInputFieldModel } from "../ui/components/MetricTextInputField";
import { DateRowModel } from "../ui/components/DateRow";
import { PublishButtonModel } from "../ui/components/PublishButton";
import { ActivityCardModel } from "../ui/components/ActivityCardModel";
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
            Object.assign(days, metrics.resolveMetric(year + "-01-01", "DeviceHistory"));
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
                    this.buildReportCards(period, cached, false, true);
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
            cache.set(period + newDateKey, { ...summary, moments: [] });
            // The comparison already contains the previous period’s numbers.
            const previous = previousPeriod(newDateKey, summary.period);
            if (!cache.has(period + previous) && Object.keys(summary.previous).length) {
                cache.set(period + previous, {
                    period: summary.period, reflections: [],
                    date: previous, values: summary.previous, previous: {}, moments: [],
                    steps: 0, offline: summary.offline, readings: {}
                });
            }
            this.previews.set(metrics, cache);
            this.buildReportCards(summary.period, summary, published, journeyStep === null);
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

        // >>> Reflection Card <<<
        const reflectionsCard = new CardModel({
            content: []
        });
        reflectionsCard.content.push(new CardHeaderModel({ title: "Reflections", iconClass: ICONS.Reflection }));
        this.model.metricSectionCardModels.push(reflectionsCard);
        
        const textAreaModel = new MetricTextInputFieldModel({
            placeholderText: "...what did you achieve today?",
            getter: () => this.getSelectedDayMetric(MetricTypeIds.Reflection),
            setter: (value: string) => this.setSelectedDayMetric(MetricTypeIds.Reflection, value)
        }

        );
        reflectionsCard.content.push(textAreaModel);

        // >>> Recovery Card <<<
        const recoveryCardModel = new CardModel({
            content: []
        });
        recoveryCardModel.content.push(new CardHeaderModel({ title: "Recovery", iconClass: ICONS.Recovery }));

        const recoveryRowModel = new DivModel({ className: "row" });
        recoveryCardModel.content.push(recoveryRowModel);

        // Sleep
        const sleepRecords = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Sleep);
        const totalSleepHours = sleepRecords.reduce( (total, sleep) => total + sleep.sleepHours, 0);
        recoveryRowModel.content.push(new MetricCardModel({ name: "Total Sleep", iconClass: ICONS.Sleep, metricValue: new TimeSpanModel({ time: totalSleepHours }) }));
        
        // Steps
        const steps = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Steps);
        recoveryRowModel.content.push(new MetricCardModel({ name: "Total Steps", iconClass: ICONS.Steps, metricValue: new MetricTextModel({ value: steps.toLocaleString() }) }));
        
        // RHR
        const rhr = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.RestingHeartRate);
        recoveryRowModel.content.push(new MetricCardModel({ name: "Resting HR", iconClass: ICONS.RestingHeartRate, metricValue: new MetricTextModel({ value: rhr.toLocaleString(), unit: "bpm" }) }));

        this.model.metricSectionCardModels.push(recoveryCardModel);

        // >>> Nutrition Card <<<
        const nutritionCardModel = new CardModel({
            content: []
        });
        nutritionCardModel.content.push(new CardHeaderModel({ title: "Nutrition", iconClass: ICONS.Nutrition }));
        this.model.metricSectionCardModels.push(nutritionCardModel);
        
        const nutritionRowModel = new DivModel({ className: "row" });
        nutritionCardModel.content.push(nutritionRowModel);

        let calories = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Calories);
        calories = Math.round(calories);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: "Calories", 
            iconClass: ICONS.None, 
            metricValue: new MetricTextModel({ 
                value: calories.toLocaleString(), 
                unit: "kcal" 
            }) 
        }));

        let protein = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Protein);
        protein = Math.round(protein);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: "Protein", 
            iconClass: ICONS.None, 
            metricValue: new MetricTextModel({ 
                value: protein.toLocaleString(), 
                unit: "g" 
            }) 
        }));

        let carbs = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Carbs);
        carbs = Math.round(carbs);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: "Carbs", 
            iconClass: ICONS.None, 
            metricValue: new MetricTextModel({ 
                value: carbs.toLocaleString(), 
                unit: "g" 
            }) 
        }));

        let fat = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Nutrition_Fat);
        fat = Math.round(fat);
        nutritionRowModel.content.push(new MetricCardModel({ 
            name: "Fat", 
            iconClass: ICONS.None, 
            metricValue: new MetricTextModel({ 
                value: fat.toLocaleString(), 
                unit: "g" 
            }) 
        }));

        // >>> Activity Card <<<
        const activityCardModel = new CardModel({
            content: []
        });
        activityCardModel.content.push(new CardHeaderModel({ title: "Activity", iconClass: ICONS.Activity }));
        this.model.metricSectionCardModels.push(activityCardModel);
    
        const activities = this.userSession.metrics.resolveMetric(this.model.selectedDateKey, MetricTypeIds.Activities);

        if (activities.length > 0) {
            const activitiesRowModel = new DivModel({ className: "activity-card-container" });
            activityCardModel.content.push(activitiesRowModel);

            activities.forEach(element => {
                activitiesRowModel.content.push(new ActivityCardModel({ 
                    activityType: element.type,
                    name: element.type,
                    duration: new TimeSpanModel({ time: element.duration / 60 }) // Kind hacky tbh
                }));
            });
        }

        // >>> Snapshot Gallery <<<
        const snapshotsCardModel = new CardModel({
            content: []
        });
        snapshotsCardModel.content.push(new CardHeaderModel({ title: "Snapshots", iconClass: ICONS.Snapshots }));
        this.model.metricSectionCardModels.push(snapshotsCardModel);
        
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
                                        label: "Delete Image",
                                        iconClass: ICONS.Delete,
                                        onClick: async () => {
                                            const snapshots =
                                                this.userSession.metrics.resolveMetric(
                                                    newDateKey,
                                                    MetricTypeIds.Snapshots
                                                );

                                            snapshots.splice(index, 1);

                                            this.userSession.metrics.setDeviceMetric(
                                                newDateKey,
                                                MetricTypeIds.Snapshots,
                                                snapshots
                                            );

                                            await this.refresh();
                                        }
                                    },
                                    {
                                        label: "Set as Main",
                                        iconClass: ICONS.LikeFilled,
                                        onClick: async () => {
                                            const snapshots =
                                                this.userSession.metrics.resolveMetric(
                                                    newDateKey,
                                                    MetricTypeIds.Snapshots
                                                );

                                            const [snapshot] = snapshots.splice(index, 1);
                                            snapshots.unshift(snapshot);

                                            this.userSession.metrics.setDeviceMetric(
                                                newDateKey,
                                                MetricTypeIds.Snapshots,
                                                snapshots
                                            );

                                            await this.refresh();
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
            labelStr: "Add",
            iconClass: ICONS.ChooseImage,
            onClick: async () => {  
                const image = await this.imageService.selectImage(1024);

                if (!image)
                    return;

                const current = metrics.resolveMetric(newDateKey, "Snapshots");
                metrics.setDeviceMetric(newDateKey, "Snapshots", [...current, { imageUrl: image }]);
                await this.refresh();
            }
        }));

        // >>> Actions <<<
        const actionsRowModel = new DivModel({ className: "row" });
        this.model.myDayActionsModel.content.push(actionsRowModel);

        actionsRowModel.content.push(
            new ActionButtonModel({ 
                iconClass: ICONS.CloudSync, 
                labelStr: "Cloud Sync", 
                onClick: async () => { 
                    await this.syncFromCloud(this.model.selectedDate); 
                    await this.refresh(); }
            })
        );

        if (this.deviceMetricsSyncService?.isAvailable()) {
            actionsRowModel.content.push(
                new ActionButtonModel({
                    iconClass: ICONS.DeviceSync,
                    labelStr: "Device Sync",
                    onClick: async () => { 
                        await this.syncFromDevice(this.model.selectedDate);
                        await this.refresh(); }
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
                labelStr: "Copy Text",
                onClick: () => this.copyAsTextToClipboard()
            })
        );
        return true;
    }

    private buildReportCards(period: ReportPeriod, summary: PeriodSummary | undefined, published: boolean, sharingUnknown: boolean) {
        const metrics = this.userSession.metrics;
        const date = this.model.selectedDateKey;
        const get = () => metrics.resolveMetric(date, periods[period].reflection);
        const loading = this.model.loading;
        const field = (key: "text" | "intention", placeholderText: string) => new MetricTextInputFieldModel({
            placeholderText,
            getter: () => get()[key],
            setter: value => metrics.setUserEditMetric(date, periods[period].reflection, {
                ...get(), [key]: value
            })
        });
        const header = new DivModel({ className: "month-heading" });
        header.content.push(
            new CardHeaderModel({ title: "Reflections", iconClass: ICONS.Reflection }),
            new CardHeaderModel({
                title: loading ? "Syncing…" : sharingUnknown ? "Sharing unknown" : published ? "Shared in Journey" : "Private",
                iconClass: loading ? ICONS.CloudSync : sharingUnknown ? ICONS.CloudError : published ? ICONS.Everyone : ICONS.Private
            })
        );
        const title = periodTitle(this.model.selectedDate, period);
        const cards = this.model.metricSectionCardModels;
        const reflectionCard = new CardModel({ content: [
            header,
            field("text", `What do you want to remember about ${title}?`),
            new CardHeaderModel({ title: "Next cycle changes · Optional", iconClass: ICONS.None }),
            field("intention", "What would you like to change next " + period + "?")
        ] });
        cards.push(reflectionCard);
        if (!summary) return;
        if (!loading) reflectionCard.content.push(new ActionButtonModel({
                labelStr: published ? "Save edits privately" : "Save privately", iconClass: ICONS.Private,
                onClick: async () => {
                    const reflection = get();
                    const dialog = this.screen.dialog;
                    if (!reflection.text.trim() && !reflection.intention.trim() && !reflection.inputs) {
                        dialog.update(new SettingsDialogModel({ title: "Write a reflection first" }));
                        return;
                    }
                    const saving = new SettingsDialogModel({ title: "Saving…", state: "busy", dismissLabel: "Hide" });
                    dialog.update(saving);
                    try {
                        await this.cloudMetricsSyncService?.saveReport(date, period, reflection);
                        if (dialog.isShowing(saving)) dialog.update(new SettingsDialogModel({
                            title: this.cloudMetricsSyncService?.isAvailable() ? "Saved privately" : "Saved on this device",
                            message: published || sharingUnknown ? "This save doesn’t change Journey." : "Only you can see this reflection.",
                            state: "success"
                        }));
                    } catch {
                        if (dialog.isShowing(saving)) dialog.update(new SettingsDialogModel({
                            title: "Couldn’t sync your reflection", message: "Your draft is on this device. Try saving again when connected.", state: "error"
                        }));
                    }
                }
            }));
        if (summary.reflections.length) cards.push(new CardModel({ content: [
            new CardHeaderModel({ title: "Monthly reflections", iconClass: ICONS.Reflection }),
            new ReflectionReviewModel(summary.reflections)
        ] }));
        if (summary.moments.length) cards.push(new CardModel({ content: [
            new CardHeaderModel({ title: "Moments to remember", iconClass: ICONS.Snapshots }),
            new MonthMomentsModel({ moments: summary.moments })
        ] }));

        const comparison = new DivModel({ className: "month-heading" });
        const previous = fromDateKey(previousPeriod(date, period));
        comparison.content.push(
            new CardHeaderModel({ title: period === "year" ? "Year in numbers" : period === "quarter" ? "Quarter in numbers" : "Month in numbers", iconClass: ICONS.Summary }),
            new CardHeaderModel({
                title: summary.offline ? "Offline" : "vs " + periodTitle(previous, period),
                iconClass: summary.offline ? ICONS.CloudError : ICONS.None
            })
        );
        const reportCard = new CardModel({ content: [
            comparison,
            new PeriodReportModel({
                report: reportValues(summary, get()), inputs: get().inputs, totalSteps: summary.steps,
                readings: summary.readings,
                healthUnavailable: summary.healthUnavailable,
                onEdit: loading ? undefined : (key, label, unit) => this.editReportInput(summary, key, label, unit, () => {
                    cards.length = 0;
                    this.buildReportCards(period, summary, published, sharingUnknown);
                    this.screen.update(this.model);
                })
            })
        ] });
        cards.push(reportCard);
        if (!loading) reportCard.content.push(new ActionButtonModel({
                labelStr: "Copy full report", iconClass: ICONS.CopyText,
                onClick: async () => {
                    const reflection = get();
                    const string = formatReport(reportValues(summary, reflection), reflection);
                    if (!string) {
                        this.screen.dialog.update(new SettingsDialogModel({ title: "Nothing to copy yet" }));
                        return;
                    }
                    try {
                        await Clipboard.write({ string: period === "month" ? string : title + "\n\n" + string });
                        this.screen.dialog.update(new SettingsDialogModel({ title: "Full report copied", state: "success" }));
                    } catch {
                        this.screen.dialog.update(new SettingsDialogModel({ title: "Couldn’t copy the report", state: "error" }));
                    }
                }
            }));
    }

    private editReportInput(summary: PeriodSummary, key: ReportInput, label: string, unit: string, onApply: () => void) {
        const metrics = this.userSession.metrics;
        const dialog = this.screen.dialog;
        const get = () => metrics.resolveMetric(summary.date, periods[summary.period].reflection);
        const field = { type: "decimal" as const, value: String(get().inputs?.[key] ?? "") };
        const edit = new SettingsDialogModel({
            title: unit ? label + " (" + unit + ")" : label,
            message: "Only for this " + summary.period + ". Clear the field to remove your entry.",
            field,
            actions: [new ActionButtonModel({
                labelStr: "Apply", iconClass: ICONS.Success,
                onClick: () => {
                    const raw = field.value.trim().replace(",", ".");
                    const value = Number(raw);
                    if (raw && (!Number.isFinite(value) || value <= 0 || (key === "bodyFat" && value > 100))) {
                        dialog.update(new SettingsDialogModel({
                            title: key === "bodyFat" ? "Enter a percentage up to 100" : "Enter a positive number",
                            state: "error", dismissLabel: "Try again", onDismiss: () => dialog.update(edit)
                        }));
                        return;
                    }
                    const reflection = get();
                    const inputs = { ...reflection.inputs };
                    if (raw) inputs[key] = value;
                    else delete inputs[key];
                    metrics.setUserEditMetric(summary.date, periods[summary.period].reflection, { ...reflection, inputs });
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
        void Promise.allSettled([
            this.syncFromCloud(date), this.syncFromDevice(date), this.syncFromExtAPI(date)
        ]).then(() => {
            if (this.loadId === loadId) void this.refreshIfDate(date);
        });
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

    async syncFromDevice(date:Date) {
        if (this.deviceMetricsSyncService?.isAvailable()) { 
            await this.deviceMetricsSyncService.sync(date);
        }
        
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
        dailyJournaltext.push("😪 Sleep");
        dailyJournaltext.push(sleepText);             // 7h 30m
        dailyJournaltext.push(``);
        dailyJournaltext.push(`🥩 Food`);
        dailyJournaltext.push(`${calories} calories`) // 2584 calories
        dailyJournaltext.push(`${protein}g protein`)  // 184g protein
        dailyJournaltext.push(`${carbs}g carbs`)      // 289g carbs
        dailyJournaltext.push(`${fat}g fat`)          // 77g fat
        nutritionNotes && dailyJournaltext.push(nutritionNotes);
        dailyJournaltext.push(``);
        dailyJournaltext.push(`💪 Workout`);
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
