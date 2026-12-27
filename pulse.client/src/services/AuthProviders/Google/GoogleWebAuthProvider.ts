import type { GoogleCredential } from "./GoogleAuthCredential";

export async function login(clientId: string): Promise<GoogleCredential> {
    await loadGoogleSdk();

    // Keep callbacks local so a dismissed popup cannot resolve the next attempt.
    return new Promise((resolve, reject) => {
        const codeClient = google.accounts.oauth2.initCodeClient({
            client_id: clientId,
            scope: "openid email profile",
            ux_mode: "popup",
            callback: response => {
                if (response.error || !response.code) {
                    reject(new Error(response.error || "No authorization code returned."));
                } else {
                    resolve({ authorizationCode: response.code });
                }
            },
            error_callback: error => reject(new Error(error.type))
        });

        codeClient.requestCode();
    });
}

function loadGoogleSdk(): Promise<void> {
    return new Promise((resolve, reject) => {
        if (window.google?.accounts?.oauth2) {
            resolve();
            return;
        }

        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;

        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Failed to load Google Identity Services."));

        document.head.appendChild(script);
    });
}
