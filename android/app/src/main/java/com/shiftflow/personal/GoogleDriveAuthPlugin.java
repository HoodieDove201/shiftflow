package com.shiftflow.personal;

import android.accounts.Account;
import android.app.Activity;
import android.app.PendingIntent;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.Arrays;
import java.util.List;

@CapacitorPlugin(name = "GoogleDriveAuth")
public class GoogleDriveAuthPlugin extends Plugin {
    private static final List<Scope> DRIVE_SCOPES = Arrays.asList(
        new Scope("https://www.googleapis.com/auth/drive.appdata"),
        new Scope("https://www.googleapis.com/auth/calendar.app.created"),
        new Scope("https://www.googleapis.com/auth/userinfo.email"),
        new Scope("https://www.googleapis.com/auth/userinfo.profile")
    );

    private ActivityResultLauncher<IntentSenderRequest> authLauncher;
    private PluginCall pendingAuthCall;

    @Override
    public void load() {
        authLauncher = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall call = pendingAuthCall;
                pendingAuthCall = null;
                if (call == null) return;

                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    try {
                        AuthorizationResult authResult = Identity
                            .getAuthorizationClient(getActivity())
                            .getAuthorizationResultFromIntent(result.getData());
                        String token = authResult.getAccessToken();
                        if (token != null && !token.isEmpty()) {
                            JSObject ret = new JSObject();
                            ret.put("accessToken", token);
                            ret.put("expiresIn", 3300);
                            call.resolve(ret);
                        } else {
                            call.reject("Google sign-in did not return an access token.");
                        }
                    } catch (ApiException e) {
                        call.reject("Google authorization failed: " + e.getStatusCode() + ": " + e.getMessage(), e);
                    } catch (Exception e) {
                        call.reject("Google authorization failed: " + e.getMessage(), e);
                    }
                } else {
                    call.reject("Google sign-in was cancelled.");
                }
            }
        );
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }

        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        String loginHint = call.getString("loginHint", null);

        AuthorizationRequest.Builder builder = AuthorizationRequest.builder()
            .setRequestedScopes(DRIVE_SCOPES);

        if (!interactive && loginHint != null && !loginHint.trim().isEmpty()) {
            builder.setAccount(new Account(loginHint.trim(), "com.google"));
        }

        AuthorizationRequest request = builder.build();
        AuthorizationClient client = Identity.getAuthorizationClient(activity);

        client.authorize(request)
            .addOnSuccessListener(result -> {
                if (result.hasResolution()) {
                    if (!interactive) {
                        call.reject("AUTH_NEEDS_INTERACTION");
                        return;
                    }
                    PendingIntent pendingIntent = result.getPendingIntent();
                    if (pendingIntent == null || authLauncher == null) {
                        call.reject("Unable to launch Google sign-in dialog.");
                        return;
                    }
                    try {
                        if (pendingAuthCall != null) {
                            pendingAuthCall.reject("Superseded by a new sign-in request.");
                        }
                        pendingAuthCall = call;
                        IntentSenderRequest intentSenderRequest = new IntentSenderRequest.Builder(
                            pendingIntent.getIntentSender()
                        ).build();
                        authLauncher.launch(intentSenderRequest);
                    } catch (Exception e) {
                        pendingAuthCall = null;
                        call.reject("Could not start Google sign-in UI: " + e.getMessage(), e);
                    }
                } else {
                    String token = result.getAccessToken();
                    if (token != null && !token.isEmpty()) {
                        JSObject ret = new JSObject();
                        ret.put("accessToken", token);
                        ret.put("expiresIn", 3300);
                        call.resolve(ret);
                    } else {
                        call.reject("Google authorization returned an empty access token.");
                    }
                }
            })
            .addOnFailureListener(e -> {
                if (e instanceof ApiException) {
                    ApiException api = (ApiException) e;
                    call.reject("Google authorization failed: " + api.getStatusCode() + ": " + api.getMessage(), e);
                } else {
                    call.reject("Google authorization failed: " + e.getMessage(), e);
                }
            });
    }

    @PluginMethod
    public void clearToken(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
            return;
        }

        String token = call.getString("token", null);
        Runnable finish = () -> {
            Identity.getSignInClient(activity).signOut()
                .addOnCompleteListener(task -> {
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                });
        };

        if (token != null && !token.trim().isEmpty()) {
            ClearTokenRequest clearRequest = ClearTokenRequest.builder()
                .setToken(token.trim())
                .build();
            Identity.getAuthorizationClient(activity)
                .clearToken(clearRequest)
                .addOnCompleteListener(task -> finish.run());
        } else {
            finish.run();
        }
    }
}
