/*
 * Your Discord status through Discord's Social SDK, in the few calls Kimono needs: sign in with
 * Discord (its PKCE flow, as a public client), keep the token fresh, connect, and set or clear
 * what you're playing. The iPhone app calls this from Kotlin (cinterop), Android through
 * kimono_discord_jni.c. Everything happens on the thread that calls kd_run; call it often.
 */
#ifndef KIMONO_DISCORD_H
#define KIMONO_DISCORD_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ok is 1 on success; on failure access and refresh are empty and error says why. */
typedef void (*kd_tokens_cb)(int ok, const char* access, const char* refresh, int32_t expires_in, const char* error, void* user);
/* Discord_Client_Status: 0 disconnected, 3 ready, and the steps between. */
typedef void (*kd_status_cb)(int status, void* user);

/*
 * Makes the client once; later calls do nothing. scheme is where Discord's sign-in comes back
 * (scheme:/authorize/callback), so each app sharing the Discord app id gets its own sign-in back;
 * NULL for Discord's own discord-<app id>.
 */
void kd_start(uint64_t app_id, const char* scheme, kd_status_cb on_status, void* user);
void kd_run(void);
/* Opens Discord's sign-in (the Discord app if it's there, else the browser) and swaps the code for tokens. */
void kd_sign_in(kd_tokens_cb done, void* user);
void kd_refresh(const char* refresh_token, kd_tokens_cb done, void* user);
/* Hands the SDK an access token and connects. */
void kd_connect(const char* access_token);
void kd_disconnect(void);
int kd_status(void);
/* type: 2 listening, 3 watching. Times are epoch milliseconds, 0 for none; strings may be NULL. */
void kd_show(int type, const char* details, const char* state, int64_t start_ms, int64_t end_ms,
             const char* large_image, const char* large_text, const char* small_image, const char* small_text);
void kd_clear(void);

#ifdef __cplusplus
}
#endif

#endif
