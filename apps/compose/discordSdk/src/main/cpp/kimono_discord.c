#include "kimono_discord.h"

#include <stdlib.h>
#include <string.h>

#include "cdiscord.h"

static Discord_Client client;
static int started = 0;
static uint64_t app = 0;
static char* scheme = NULL;
static kd_status_cb status_cb = NULL;
static void* status_user = NULL;

static Discord_String str(const char* s) {
    Discord_String out = { (uint8_t*)s, s ? strlen(s) : 0 };
    return out;
}

/* A string the SDK handed over, as a C string of our own; frees the SDK's. */
static char* take(Discord_String s) {
    char* out = malloc(s.size + 1);
    if (s.size) memcpy(out, s.ptr, s.size);
    out[s.size] = 0;
    if (s.ptr) Discord_Free(s.ptr);
    return out;
}

/* Why a result failed, and drops it. */
static char* failure(Discord_ClientResult* result) {
    Discord_String error = { 0 };
    Discord_ClientResult_Error(result, &error);
    Discord_ClientResult_Drop(result);
    return take(error);
}

static void on_status(Discord_Client_Status status, Discord_Client_Error error, int32_t detail, void* user) {
    (void)error; (void)detail; (void)user;
    if (status_cb) status_cb((int)status, status_user);
}

void kd_start(uint64_t app_id, const char* return_scheme, kd_status_cb on_status_changed, void* user) {
    status_cb = on_status_changed;
    status_user = user;
    if (started) return;
    started = 1;
    app = app_id;
    if (return_scheme && *return_scheme) scheme = strdup(return_scheme);
    Discord_Client_Init(&client);
    Discord_Client_SetApplicationId(&client, app_id);
    Discord_Client_SetStatusChangedCallback(&client, on_status, NULL, NULL);
}

void kd_run(void) {
    if (started) Discord_RunCallbacks();
}

struct pending {
    kd_tokens_cb done;
    void* user;
    char* verifier;
};

static void finish(struct pending* p, int ok, const char* access, const char* refresh, int32_t expires, const char* error) {
    p->done(ok, access, refresh, expires, error, p->user);
    free(p->verifier);
    free(p);
}

static void on_tokens(Discord_ClientResult* result, Discord_String access, Discord_String refresh,
                      Discord_AuthorizationTokenType type, int32_t expires, Discord_String scopes, void* user) {
    (void)type;
    struct pending* p = user;
    char* a = take(access);
    char* r = take(refresh);
    free(take(scopes));
    if (Discord_ClientResult_Successful(result)) {
        Discord_ClientResult_Drop(result);
        finish(p, 1, a, r, expires, "");
    } else {
        char* why = failure(result);
        finish(p, 0, "", "", 0, why);
        free(why);
    }
    free(a);
    free(r);
}

static void on_code(Discord_ClientResult* result, Discord_String code, Discord_String redirect, void* user) {
    struct pending* p = user;
    char* c = take(code);
    char* uri = take(redirect);
    if (Discord_ClientResult_Successful(result)) {
        Discord_ClientResult_Drop(result);
        Discord_Client_GetToken(&client, app, str(c), str(p->verifier), str(uri), on_tokens, NULL, p);
    } else {
        char* why = failure(result);
        finish(p, 0, "", "", 0, why);
        free(why);
    }
    free(c);
    free(uri);
}

void kd_sign_in(kd_tokens_cb done, void* user) {
    struct pending* p = calloc(1, sizeof *p);
    p->done = done;
    p->user = user;

    Discord_AuthorizationCodeVerifier verifier;
    Discord_Client_CreateAuthorizationCodeVerifier(&client, &verifier);
    Discord_String v = { 0 };
    Discord_AuthorizationCodeVerifier_Verifier(&verifier, &v);
    p->verifier = take(v);
    Discord_AuthorizationCodeChallenge challenge;
    Discord_AuthorizationCodeVerifier_Challenge(&verifier, &challenge);

    Discord_String scopes = { 0 };
    Discord_Client_GetDefaultPresenceScopes(&scopes);
    Discord_AuthorizationArgs args;
    Discord_AuthorizationArgs_Init(&args);
    Discord_AuthorizationArgs_SetClientId(&args, app);
    Discord_AuthorizationArgs_SetScopes(&args, scopes);
    Discord_AuthorizationArgs_SetCodeChallenge(&args, &challenge);
    if (scheme) {
        Discord_String custom = str(scheme);
        Discord_AuthorizationArgs_SetCustomSchemeParam(&args, &custom);
    }
    Discord_Client_Authorize(&client, &args, on_code, NULL, p);

    Discord_AuthorizationArgs_Drop(&args);
    Discord_AuthorizationCodeChallenge_Drop(&challenge);
    Discord_AuthorizationCodeVerifier_Drop(&verifier);
    if (scopes.ptr) Discord_Free(scopes.ptr);
}

void kd_refresh(const char* refresh_token, kd_tokens_cb done, void* user) {
    struct pending* p = calloc(1, sizeof *p);
    p->done = done;
    p->user = user;
    Discord_Client_RefreshToken(&client, app, str(refresh_token), on_tokens, NULL, p);
}

static void on_token_set(Discord_ClientResult* result, void* user) {
    (void)user;
    int ok = Discord_ClientResult_Successful(result);
    Discord_ClientResult_Drop(result);
    if (ok) Discord_Client_Connect(&client);
}

void kd_connect(const char* access_token) {
    Discord_Client_UpdateToken(&client, Discord_AuthorizationTokenType_Bearer, str(access_token), on_token_set, NULL, NULL);
}

void kd_disconnect(void) {
    if (started) Discord_Client_Disconnect(&client);
}

int kd_status(void) {
    return started ? (int)Discord_Client_GetStatus(&client) : 0;
}

static void on_presence(Discord_ClientResult* result, void* user) {
    (void)user;
    Discord_ClientResult_Drop(result);
}

/* Discord wants 2 to 128 characters. */
static char* fit(const char* s) {
    size_t n = strlen(s);
    if (n > 128) n = 128;
    char* out = malloc(n < 2 ? 3 : n + 1);
    memcpy(out, s, n);
    while (n < 2) out[n++] = ' ';
    out[n] = 0;
    return out;
}

static void set_text(Discord_Activity* a, void (*set)(Discord_Activity*, Discord_String*), const char* s) {
    if (!s || !*s) return;
    char* f = fit(s);
    Discord_String v = str(f);
    set(a, &v);
    free(f);
}

static void set_asset(Discord_ActivityAssets* a, void (*set)(Discord_ActivityAssets*, Discord_String*), const char* s, int text) {
    if (!s || !*s) return;
    char* f = text ? fit(s) : NULL;
    Discord_String v = str(f ? f : s);
    set(a, &v);
    free(f);
}

void kd_show(int type, const char* details, const char* state, int64_t start_ms, int64_t end_ms,
             const char* large_image, const char* large_text, const char* small_image, const char* small_text) {
    if (!started) return;
    Discord_Activity activity;
    Discord_Activity_Init(&activity);
    Discord_Activity_SetType(&activity, (Discord_ActivityTypes)type);
    /* The member list shows the song or show, not the app's name. */
    Discord_StatusDisplayTypes display = Discord_StatusDisplayTypes_Details;
    Discord_Activity_SetStatusDisplayType(&activity, &display);
    set_text(&activity, Discord_Activity_SetDetails, details);
    set_text(&activity, Discord_Activity_SetState, state);

    if (start_ms > 0) {
        Discord_ActivityTimestamps times;
        Discord_ActivityTimestamps_Init(&times);
        Discord_ActivityTimestamps_SetStart(&times, (uint64_t)start_ms);
        if (end_ms > 0) Discord_ActivityTimestamps_SetEnd(&times, (uint64_t)end_ms);
        Discord_Activity_SetTimestamps(&activity, &times);
        Discord_ActivityTimestamps_Drop(&times);
    }

    if ((large_image && *large_image) || (small_image && *small_image)) {
        Discord_ActivityAssets assets;
        Discord_ActivityAssets_Init(&assets);
        set_asset(&assets, Discord_ActivityAssets_SetLargeImage, large_image, 0);
        set_asset(&assets, Discord_ActivityAssets_SetLargeText, large_text, 1);
        set_asset(&assets, Discord_ActivityAssets_SetSmallImage, small_image, 0);
        set_asset(&assets, Discord_ActivityAssets_SetSmallText, small_text, 1);
        Discord_Activity_SetAssets(&activity, &assets);
        Discord_ActivityAssets_Drop(&assets);
    }

    Discord_Client_UpdateRichPresence(&client, &activity, on_presence, NULL, NULL);
    Discord_Activity_Drop(&activity);
}

void kd_clear(void) {
    if (started) Discord_Client_ClearRichPresence(&client);
}
