/* kimono_discord.h for Kotlin on Android (app.kimono.discordsdk.Native). Callbacks arrive on the thread that calls run(). */
#include <jni.h>
#include <stdlib.h>

#include "kimono_discord.h"

static JavaVM* vm;

JNIEXPORT jint JNI_OnLoad(JavaVM* v, void* reserved) {
    (void)reserved;
    vm = v;
    return JNI_VERSION_1_6;
}

static JNIEnv* env_now(void) {
    JNIEnv* env = NULL;
    if ((*vm)->GetEnv(vm, (void**)&env, JNI_VERSION_1_6) != JNI_OK) (*vm)->AttachCurrentThread(vm, &env, NULL);
    return env;
}

static jobject status_listener;

static void on_status(int status, void* user) {
    (void)user;
    JNIEnv* env = env_now();
    if (!status_listener) return;
    jclass c = (*env)->GetObjectClass(env, status_listener);
    jmethodID m = (*env)->GetMethodID(env, c, "onStatus", "(I)V");
    (*env)->CallVoidMethod(env, status_listener, m, status);
    (*env)->DeleteLocalRef(env, c);
}

/* user is a global ref to a Native.Tokens, let go of once it's answered. */
static void on_tokens(int ok, const char* access, const char* refresh, int32_t expires, const char* error, void* user) {
    JNIEnv* env = env_now();
    jobject listener = user;
    jclass c = (*env)->GetObjectClass(env, listener);
    jmethodID m = (*env)->GetMethodID(env, c, "onTokens", "(ZLjava/lang/String;Ljava/lang/String;ILjava/lang/String;)V");
    jstring a = (*env)->NewStringUTF(env, access);
    jstring r = (*env)->NewStringUTF(env, refresh);
    jstring e = (*env)->NewStringUTF(env, error);
    (*env)->CallVoidMethod(env, listener, m, (jboolean)ok, a, r, (jint)expires, e);
    (*env)->DeleteLocalRef(env, a);
    (*env)->DeleteLocalRef(env, r);
    (*env)->DeleteLocalRef(env, e);
    (*env)->DeleteLocalRef(env, c);
    (*env)->DeleteGlobalRef(env, listener);
}

/* A Kotlin string as UTF-8, or NULL; release with done(). */
static const char* utf(JNIEnv* env, jstring s) { return s ? (*env)->GetStringUTFChars(env, s, NULL) : NULL; }
static void done(JNIEnv* env, jstring s, const char* c) { if (s) (*env)->ReleaseStringUTFChars(env, s, c); }

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_start(JNIEnv* env, jclass cls, jlong app, jstring scheme, jobject listener) {
    (void)cls;
    if (status_listener) (*env)->DeleteGlobalRef(env, status_listener);
    status_listener = (*env)->NewGlobalRef(env, listener);
    const char* s = utf(env, scheme);
    kd_start((uint64_t)app, s, on_status, NULL);
    done(env, scheme, s);
}

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_run(JNIEnv* env, jclass cls) { (void)env; (void)cls; kd_run(); }

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_signIn(JNIEnv* env, jclass cls, jobject listener) {
    (void)cls;
    kd_sign_in(on_tokens, (*env)->NewGlobalRef(env, listener));
}

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_refresh(JNIEnv* env, jclass cls, jstring token, jobject listener) {
    (void)cls;
    const char* t = utf(env, token);
    kd_refresh(t, on_tokens, (*env)->NewGlobalRef(env, listener));
    done(env, token, t);
}

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_connect(JNIEnv* env, jclass cls, jstring token) {
    (void)cls;
    const char* t = utf(env, token);
    kd_connect(t);
    done(env, token, t);
}

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_disconnect(JNIEnv* env, jclass cls) { (void)env; (void)cls; kd_disconnect(); }

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_show(JNIEnv* env, jclass cls, jint type, jstring details, jstring state, jlong start, jlong end,
                                                              jstring large, jstring largeText, jstring small, jstring smallText) {
    (void)cls;
    const char *d = utf(env, details), *s = utf(env, state), *l = utf(env, large), *lt = utf(env, largeText), *sm = utf(env, small), *st = utf(env, smallText);
    kd_show(type, d, s, start, end, l, lt, sm, st);
    done(env, details, d); done(env, state, s); done(env, large, l); done(env, largeText, lt); done(env, small, sm); done(env, smallText, st);
}

JNIEXPORT void JNICALL Java_app_kimono_discordsdk_Native_clear(JNIEnv* env, jclass cls) { (void)env; (void)cls; kd_clear(); }
