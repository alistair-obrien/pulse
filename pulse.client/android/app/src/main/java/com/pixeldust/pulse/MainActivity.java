package com.pixeldust.pulse;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;

import com.getcapacitor.BridgeActivity;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;
import com.pixeldust.pulse.health.HealthConnectPlugin;

import java.util.Set;

public class MainActivity extends BridgeActivity {
    public ActivityResultLauncher<Set<String>> healthPermissionLauncher;

    private boolean updatePromptOpen;
    private final ActivityResultLauncher<IntentSenderRequest> updateLauncher = registerForActivityResult(
        new ActivityResultContracts.StartIntentSenderForResult(), result -> updatePromptOpen = false
    );

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HealthConnectPlugin.class);

        super.onCreate(savedInstanceState);
    }

    @Override
    public void onStart() {
        // The result callback can run during onStart when returning from Google Play.
        boolean returningFromUpdate = updatePromptOpen;
        super.onStart();

        if (!getResources().getBoolean(R.bool.check_for_updates) || returningFromUpdate) {
            return;
        }

        AppUpdateManager updates = AppUpdateManagerFactory.create(this);
        updates.getAppUpdateInfo().addOnSuccessListener(this, info -> {
            int availability = info.updateAvailability();
            boolean available = availability == UpdateAvailability.UPDATE_AVAILABLE;
            boolean inProgress = availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;
            if (isFinishing() || (!available && !inProgress)) {
                return;
            }

            AppUpdateOptions options = AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build();
            if ((inProgress || info.isUpdateTypeAllowed(options)) &&
                updates.startUpdateFlowForResult(info, updateLauncher, options)) {
                updatePromptOpen = true;
            } else {
                showPlayStorePrompt();
            }
        });
    }

    private void showPlayStorePrompt() {
        updatePromptOpen = true;
        new AlertDialog.Builder(this)
            .setMessage(R.string.update_available)
            .setPositiveButton(R.string.update, (dialog, which) -> {
                Uri store = Uri.parse("https://play.google.com/store/apps/details?id=" + getPackageName());
                startActivity(new Intent(Intent.ACTION_VIEW, store));
            })
            .setNegativeButton(android.R.string.cancel, null)
            .setOnDismissListener(dialog -> updatePromptOpen = false)
            .show();
    }
}
