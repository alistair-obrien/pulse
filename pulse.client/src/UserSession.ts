import type { PulseAppConfig } from "./PulseAppConfig";
import { JourneyStepRepository as JourneyStepRepository } from "./repositories/JourneyStepRepository";
import { MetricsRepository } from "./repositories/MetricsRepository";
import { UserDataRepository } from "./repositories/UserDataRepository";

export const activityThemes = ["Sage", "Wildlife", "Classic"] as const;
export type ActivityTheme = typeof activityThemes[number];
export const myDayThemes = ["Valley", "Summer", "Classic"] as const;
export type MyDayTheme = typeof myDayThemes[number];

export class UserSession {

    private static readonly LAST_USER_KEY = "pulse:last-user-id";
    private static readonly ACTIVITY_THEME_KEY = "pulse:activity-theme";
    private static readonly MY_DAY_THEME_KEY = "pulse:my-day-theme";
    private static readonly METRIC_ICONS_KEY = "pulse:metric-icons";

    private metricsRepository!:MetricsRepository;
    private userDataRepository!:UserDataRepository;
    private journeyStepRepository!:JourneyStepRepository;

    private _userId:string | null = null;
    private _activityTheme: ActivityTheme;
    private _myDayTheme: MyDayTheme;
    private _metricIcons: boolean;
    get userId() :string | null {
        return this._userId;
    }

    private readonly appConfig:PulseAppConfig;

    constructor(appConfig: PulseAppConfig) {
        this.appConfig = appConfig;
        const savedTheme = localStorage.getItem(UserSession.ACTIVITY_THEME_KEY);
        this._activityTheme = activityThemes.find(theme => theme === savedTheme) ?? "Sage";
        const savedDayTheme = localStorage.getItem(UserSession.MY_DAY_THEME_KEY);
        this._myDayTheme = myDayThemes.find(theme => theme === savedDayTheme) ?? "Valley";
        this._metricIcons = localStorage.getItem(UserSession.METRIC_ICONS_KEY) === "true";

        const lastUserId = localStorage.getItem(
            UserSession.LAST_USER_KEY
        );

        this.changeUser(lastUserId);
    }

    get metrics(): MetricsRepository {
        return this.metricsRepository;
    }

    get userData(): UserDataRepository {
        return this.userDataRepository;
    }

    get activityTheme(): ActivityTheme {
        return this._activityTheme;
    }

    set activityTheme(theme: ActivityTheme) {
        localStorage.setItem(UserSession.ACTIVITY_THEME_KEY, theme);
        this._activityTheme = theme;
    }

    get myDayTheme(): MyDayTheme {
        return this._myDayTheme;
    }

    set myDayTheme(theme: MyDayTheme) {
        localStorage.setItem(UserSession.MY_DAY_THEME_KEY, theme);
        this._myDayTheme = theme;
    }

    get metricIcons(): boolean {
        return this._metricIcons;
    }

    set metricIcons(enabled: boolean) {
        localStorage.setItem(UserSession.METRIC_ICONS_KEY, String(enabled));
        this._metricIcons = enabled;
    }

    get journey(): JourneyStepRepository {
    return this.journeyStepRepository;
}

    private changeUser(userId: string | null) {

        if (userId === null) {
            localStorage.removeItem(UserSession.LAST_USER_KEY);
        } else {
            localStorage.setItem(
                UserSession.LAST_USER_KEY,
                userId
            );
        }

        const prefix = userId === null
            ? `pulse_${this.appConfig.environment}:local`
            : `pulse_${this.appConfig.environment}:user:${userId}`;

        this.metricsRepository = new MetricsRepository(this.appConfig, prefix);
        this.userDataRepository = new UserDataRepository(this.appConfig, prefix);
        this.journeyStepRepository = new JourneyStepRepository(this.appConfig, prefix);

        this._userId = userId
    }

    setUser(userId: string) {
        this.changeUser(userId);
    }

    clearUser() {
        this.changeUser(null);
    }
}
