import type { PulseAppConfig } from '../PulseAppConfig';
import type { UserSession } from '../UserSession';
import type { AuthService } from '../services/AuthService';
import { GooglePopupError } from '../services/AuthProviders/Google/GoogleWebAuthProvider';
import type { CloudSyncService } from '../services/CloudSyncService';
import type { DeviceMetricsSyncService } from '../services/DeviceMetricsSyncService';
import type { ExternalAPIMetricsSyncService } from '../services/ExternalAPIMetricsSyncService';
import type { ImageService } from '../services/ImageService';
import { SettingsDialog } from '../ui/components/SettingsDialog';
import { MeScreen, type Setting } from '../ui/screens/Me';

interface Dependencies {
    config: PulseAppConfig;
    userSession: UserSession;
    authService: AuthService;
    externalAPIServices: ExternalAPIMetricsSyncService[];
    cloudSyncService: CloudSyncService;
    deviceMetricsSyncService?: DeviceMetricsSyncService;
    imageService: ImageService;
    setVersionVisibility: (show: boolean) => void;
}

export class MeController {
    readonly screen = new MeScreen();
    private readonly dialog = new SettingsDialog();
    private readonly services: Dependencies;
    private readonly versionKey: string;
    private showVersion: boolean;
    private syncing = false;

    constructor(services: Dependencies) {
        this.services = services;
        this.versionKey = `pulse_${services.config.environment}:show-version`;
        const saved = localStorage.getItem(this.versionKey);
        this.showVersion = saved === null ? services.config.showDebugVersionAnnotation : saved === 'true';
        services.setVersionVisibility(this.showVersion);
        this.refresh();
    }

    refresh() {
        const { authService, userSession, config, externalAPIServices } = this.services;
        const profile = userSession.userData.getUserData();
        const signedIn = authService.isLoggedIn();
        const connections: Setting[] = [
            {
                label: 'Cloud sync', icon: 'cloud-line', value: this.syncing ? 'Syncing…' : signedIn ? 'On' : 'Off',
                select: () => this.dialog.show({
                    title: 'Cloud sync',
                    message: signedIn ? 'Sync your profile and today’s entries with Pulse.'
                        : 'Sign in to save your profile and daily entries to the cloud.',
                    primary: signedIn
                        ? { label: 'Sync now', run: () => this.sync() }
                        : { label: 'Sign in with Google', run: () => this.login() },
                    dismiss: 'Cancel'
                })
            },
            {
                label: 'Health Connect', icon: 'heart-pulse-line',
                value: config.platform === 'android' ? 'Manage' : 'Android',
                select: () => this.configureDevice()
            }
        ];
        for (const service of externalAPIServices) {
            connections.push({
                label: service.name, icon: 'link',
                select: () => this.editField(`${service.name} API key`, service.getAPIKey(),
                    value => service.setAPIKey(value), 'password')
            });
        }

        this.screen.update({
            signedIn,
            displayName: profile.displayName ?? '',
            photo: profile.profileImage,
            editName: () => this.editField('Display name', profile.displayName ?? '',
                value => userSession.userData.setDisplayName(value)),
            accountAction: () => signedIn ? this.confirmLogout() : this.login(),
            connections,
            preferences: [
                {
                    label: 'Show version info', icon: 'code-s-slash-line', value: this.showVersion,
                    select: () => {
                        this.showVersion = !this.showVersion;
                        localStorage.setItem(this.versionKey, String(this.showVersion));
                        this.services.setVersionVisibility(this.showVersion);
                        this.refresh();
                    }
                },
                {
                    label: 'Profile photo', icon: 'image-line', value: profile.profileImage ? 'Change' : 'Add',
                    select: () => this.choosePhoto()
                }
            ],
            about: { label: 'About Pulse', icon: 'information-line', select: () => this.about() }
        });
    }

    private editField(title: string, current: string, save: (value: string) => void, type = 'text') {
        const field = document.createElement('input');
        field.type = type;
        field.value = current;
        field.setAttribute('aria-label', title);
        this.dialog.show({
            title, field, dismiss: 'Cancel',
            primary: { label: 'Save', run: () => {
                save(field.value.trim());
                this.dialog.close();
                this.refresh();
            }}
        });
    }

    private async choosePhoto() {
        const photo = await this.services.imageService.selectImage();
        if (!photo) return;
        try {
            this.services.userSession.userData.setProfileImage(photo);
            this.refresh();
        } catch {
            this.dialog.show({ state: 'error', title: 'Couldn’t save photo',
                message: 'Check the available storage on this device and try a smaller photo.' });
        }
    }

    private async login() {
        const attempt = new AbortController();
        this.dialog.show({
            state: 'busy', title: 'Signing in…', message: 'Connecting your Google account to Pulse.',
            dismiss: 'Cancel', onDismiss: () => attempt.abort()
        });

        try {
            await this.services.authService.login('google', attempt.signal);
        } catch (error) {
            if (attempt.signal.aborted) return;
            this.dialog.show({
                state: 'error', title: 'Couldn’t sign in',
                message: error instanceof GooglePopupError ? error.message
                    : 'Pulse couldn’t complete the connection. Your local data is still on this device.',
                primary: { label: 'Try again', run: () => this.login() },
                dismiss: 'Stay offline'
            });
            return;
        }
        this.refresh();
        await this.sync(true);
    }

    private async sync(afterLogin = false) {
        if (this.syncing) {
            this.dialog.show({ title: 'Sync in progress', message: 'Pulse is already syncing your data.' });
            return;
        }
        this.syncing = true;
        let hidden = false;
        this.dialog.show({
            state: 'busy', title: 'Syncing…',
            message: 'Saving your profile and today’s entries to the cloud.',
            dismiss: 'Hide',
            onDismiss: () => {
                hidden = true;
                this.refresh();
            }
        });
        const synced = await this.services.cloudSyncService.sync(new Date());
        this.syncing = false;
        this.refresh();
        if (hidden) return;
        if (!synced) {
            this.dialog.show({
                state: 'error', title: 'Couldn’t sync',
                message: afterLogin ? 'You’re signed in, but Pulse couldn’t sync your data.'
                    : 'Pulse couldn’t finish syncing your data. Please try again.',
                primary: { label: 'Try again', run: () => this.sync() },
                dismiss: 'Later'
            });
            return;
        }
        this.dialog.show({
            state: 'success', title: afterLogin ? 'You’re signed in' : 'Sync complete',
            message: afterLogin ? 'Your Google account is connected.' : 'Your profile and today’s entries are synced.',
            primary: { label: 'Done', run: () => this.dialog.close() }
        });
    }

    private confirmLogout() {
        if (this.syncing) {
            this.dialog.show({ title: 'Sync in progress', message: 'Wait for sync to finish before signing out.' });
            return;
        }
        this.dialog.show({
            title: 'Sign out?', message: 'Cloud sync will pause and Pulse will switch back to your local profile.',
            primary: { label: 'Sign out', run: () => {
                this.services.authService.logout();
                this.services.userSession.clearUser();
                this.dialog.close();
                this.refresh();
            }},
            dismiss: 'Cancel'
        });
    }

    private async configureDevice() {
        const { config, deviceMetricsSyncService } = this.services;
        if (config.platform !== 'android' || !deviceMetricsSyncService) {
            this.dialog.show({ title: 'Health Connect', message: 'Open Pulse on Android to manage Health Connect permissions.' });
            return;
        }
        try {
            await deviceMetricsSyncService.configure();
        } catch {
            this.dialog.show({ state: 'error', title: 'Couldn’t open Health Connect',
                message: 'Check that Health Connect is installed and available on this device.' });
        }
    }

    private about() {
        const { platform, versionNumber, environment } = this.services.config;
        this.dialog.show({
            title: 'About Pulse',
            message: platform === 'web' ? `Pulse for web · ${environment}` : `Pulse v${versionNumber} · ${environment}`,
            primary: platform === 'android' ? {
                label: 'Open Google Play',
                run: () => { window.location.href = 'market://details?id=com.pixeldust.pulse'; }
            } : undefined,
            dismiss: 'Done'
        });
    }
}
