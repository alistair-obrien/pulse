import type { GoogleCredential } from './GoogleAuthCredential';

let sdk: Promise<void> | undefined;

export class GooglePopupError extends Error {}

export async function login(clientId: string, signal?: AbortSignal): Promise<GoogleCredential> {
    await loadGoogleSdk();
    signal?.throwIfAborted();

    // A late callback from a cancelled popup must never complete a subsequent attempt.
    return new Promise((resolve, reject) => {
        const client = google.accounts.oauth2.initCodeClient({
            client_id: clientId,
            scope: 'openid email profile',
            ux_mode: 'popup',
            callback: response => {
                if (response.error || !response.code) {
                    reject(new GooglePopupError('Google didn’t finish signing you in.'));
                } else {
                    resolve({ authorizationCode: response.code });
                }
            },
            error_callback: error => {
                const message = {
                    popup_closed: 'The Google window closed before sign-in finished.',
                    popup_failed_to_open: 'Allow pop-ups for Pulse, then try again.',
                    unknown: 'Google couldn’t open the sign-in window.'
                }[error.type];
                reject(new GooglePopupError(message));
            }
        });
        client.requestCode();
    });
}

function loadGoogleSdk(): Promise<void> {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    sdk ??= new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            script.remove();
            sdk = undefined;
            reject(new GooglePopupError('Couldn’t load Google sign-in. Check your connection and try again.'));
        };
        document.head.appendChild(script);
    });
    return sdk;
}
