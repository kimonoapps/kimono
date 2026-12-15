/*
 * Kimono's Discord status: one Discord Social SDK client per person who linked
 * Discord to their Kimono account, each showing what they have on in Music,
 * Watch or Books. The Portal does the rest (the sign-in, its tokens, what's on) and
 * drives this over one TCP connection, a line per command, fields split by tabs:
 *
 *   key      <key>                       must come first (KIMONO_DISCORD_KEY)
 *   connect  <who> <access token>        signs in (again) as them
 *   show     <who> <type> <details> <state> <start ms> <end ms> <image> <image text> [<name> <logo> <logo text>
 *            [<button> <link> [<button> <link>]]]
 *            <type> is Discord's activity type, with /name or /state after it to have the member
 *            list show the name or the state instead of the details ("3/name": the activity's name)
 *   clear    <who>                       nothing on
 *   drop     <who>                       signs out and forgets them
 *
 * It answers with `status <who> <n>` as each client's state changes (3 is
 * ready) and `failed <who> <why>` when Discord turns something down. Clients
 * outlive the connection: a Portal that restarts says `connect` again.
 */
#include <errno.h>
#include <netinet/in.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#include "cdiscord.h"

#define APP_ID 1580036008488214531ULL
#define MAX_LINE 8192

typedef struct Person {
    char* who;
    Discord_Client client;
    struct Person* next;
} Person;

static Person* people = NULL;
static int portal = -1;
static int trusted = 0;
static const char* key = NULL;

static Discord_String str(const char* s) {
    Discord_String out = { (uint8_t*)s, s ? strlen(s) : 0 };
    return out;
}

/* A line to the Portal, if one's listening; tabs and newlines in values are the Portal's to keep out. */
static void say(const char* fmt, ...) {
    if (portal < 0 || !trusted) return;
    char line[1024];
    va_list ap;
    va_start(ap, fmt);
    int n = vsnprintf(line, sizeof line - 1, fmt, ap);
    va_end(ap);
    if (n < 0) return;
    if (n > (int)sizeof line - 2) n = sizeof line - 2;
    line[n++] = '\n';
    if (send(portal, line, n, MSG_NOSIGNAL) < 0) { close(portal); portal = -1; trusted = 0; }
}

static Person* find(const char* who) {
    for (Person* p = people; p; p = p->next) if (!strcmp(p->who, who)) return p;
    return NULL;
}

static void on_status(Discord_Client_Status status, Discord_Client_Error error, int32_t detail, void* user) {
    Person* p = user;
    fprintf(stderr, "%s: status %d, error %d (%d)\n", p->who, (int)status, (int)error, (int)detail);
    say("status\t%s\t%d\t%d", p->who, (int)status, (int)error);
}

static Person* person(const char* who) {
    Person* p = find(who);
    if (p) return p;
    p = calloc(1, sizeof *p);
    p->who = strdup(who);
    Discord_Client_Init(&p->client);
    Discord_Client_SetApplicationId(&p->client, APP_ID);
    Discord_Client_SetStatusChangedCallback(&p->client, on_status, NULL, p);
    p->next = people;
    people = p;
    return p;
}

/* Why a result failed, said to the Portal; true when it didn't. */
static int fine(Discord_ClientResult* result, const char* who) {
    int ok = Discord_ClientResult_Successful(result);
    if (!ok) {
        Discord_String error = { 0 };
        Discord_ClientResult_Error(result, &error);
        fprintf(stderr, "%s: %.*s\n", who, (int)error.size, error.ptr ? (const char*)error.ptr : "");
        say("failed\t%s\t%.*s", who, (int)error.size, error.ptr ? (const char*)error.ptr : "");
        if (error.ptr) Discord_Free(error.ptr);
    }
    Discord_ClientResult_Drop(result);
    return ok;
}

static void on_token(Discord_ClientResult* result, void* user) {
    Person* p = user;
    if (!fine(result, p->who)) return;
    /* Already connected (the Portal reconnected and signs everyone in again): no status change
     * will come, so the Portal is told where the client stands now. */
    Discord_Client_Status now = Discord_Client_GetStatus(&p->client);
    if (now == Discord_Client_Status_Ready) say("status\t%s\t%d\t0", p->who, (int)now);
    else Discord_Client_Connect(&p->client);
}

static void on_presence(Discord_ClientResult* result, void* user) {
    fine(result, ((Person*)user)->who);
}

/* Discord wants 2 to 128 characters. */
static void set_text(Discord_Activity* a, void (*set)(Discord_Activity*, Discord_String*), const char* s) {
    if (!s || !*s) return;
    char f[132];
    size_t n = strlen(s);
    if (n > 128) n = 128;
    memcpy(f, s, n);
    while (n < 2) f[n++] = ' ';
    f[n] = 0;
    Discord_String v = str(f);
    set(a, &v);
}

static void show(Person* p, char** f, int n) {
    Discord_Activity activity;
    Discord_Activity_Init(&activity);
    Discord_Activity_SetType(&activity, (Discord_ActivityTypes)atoi(f[2]));
    /* The member list shows the song or show (the details) unless the Portal says otherwise. */
    const char* line = strchr(f[2], '/');
    Discord_StatusDisplayTypes display = !line ? Discord_StatusDisplayTypes_Details
        : !strcmp(line + 1, "name") ? Discord_StatusDisplayTypes_Name
        : !strcmp(line + 1, "state") ? Discord_StatusDisplayTypes_State : Discord_StatusDisplayTypes_Details;
    Discord_Activity_SetStatusDisplayType(&activity, &display);
    set_text(&activity, Discord_Activity_SetDetails, f[3]);
    set_text(&activity, Discord_Activity_SetState, f[4]);
    long long start = atoll(f[5]), end = atoll(f[6]);
    if (start > 0) {
        Discord_ActivityTimestamps times;
        Discord_ActivityTimestamps_Init(&times);
        Discord_ActivityTimestamps_SetStart(&times, (uint64_t)start);
        if (end > 0) Discord_ActivityTimestamps_SetEnd(&times, (uint64_t)end);
        Discord_Activity_SetTimestamps(&activity, &times);
        Discord_ActivityTimestamps_Drop(&times);
    }
    /* "Playing Kimono Books" rather than the app's own name, when the Portal says. */
    if (n >= 10 && *f[9]) Discord_Activity_SetName(&activity, str(f[9]));
    const char* small = n >= 11 ? f[10] : "";
    if (*f[7] || *small) {
        Discord_ActivityAssets assets;
        Discord_ActivityAssets_Init(&assets);
        if (*f[7]) {
            Discord_String image = str(f[7]);
            Discord_ActivityAssets_SetLargeImage(&assets, &image);
            if (*f[8]) {
                char t[132];
                snprintf(t, sizeof t, "%s%s", f[8], strlen(f[8]) < 2 ? " " : "");
                Discord_String text = str(t);
                Discord_ActivityAssets_SetLargeText(&assets, &text);
            }
        }
        /* The app's logo, in the cover's corner. */
        if (*small) {
            Discord_String image = str(small);
            Discord_ActivityAssets_SetSmallImage(&assets, &image);
            if (n >= 12 && strlen(f[11]) >= 2) {
                Discord_String text = str(f[11]);
                Discord_ActivityAssets_SetSmallText(&assets, &text);
            }
        }
        Discord_Activity_SetAssets(&activity, &assets);
        Discord_ActivityAssets_Drop(&assets);
    }
    /* Up to two buttons, a label and a link each ("Open in Kimono", "Listen together"). */
    for (int b = 12; b + 1 < n && b < 16; b += 2) {
        if (!*f[b] || strncmp(f[b + 1], "http", 4)) continue;
        Discord_ActivityButton button;
        Discord_ActivityButton_Init(&button);
        Discord_ActivityButton_SetLabel(&button, str(f[b]));
        Discord_ActivityButton_SetUrl(&button, str(f[b + 1]));
        Discord_Activity_AddButton(&activity, &button);
        Discord_ActivityButton_Drop(&button);
    }
    Discord_Client_UpdateRichPresence(&p->client, &activity, on_presence, NULL, p);
    Discord_Activity_Drop(&activity);
}

static void drop(const char* who) {
    for (Person** at = &people; *at; at = &(*at)->next) {
        if (strcmp((*at)->who, who)) continue;
        Person* p = *at;
        *at = p->next;
        Discord_Client_ClearRichPresence(&p->client);
        Discord_Client_Disconnect(&p->client);
        Discord_Client_Drop(&p->client);
        free(p->who);
        free(p);
        return;
    }
}

static void command(char* line) {
    char* f[16] = { 0 };
    int n = 0;
    for (char* s = line; n < 16;) {
        f[n++] = s;
        char* tab = strchr(s, '\t');
        if (!tab) break;
        *tab = 0;
        s = tab + 1;
    }
    for (int i = n; i < 12; i++) f[i] = "";
    if (!strcmp(f[0], "key")) {
        trusted = !strcmp(f[1], key);
        if (!trusted) { close(portal); portal = -1; }
        return;
    }
    if (!trusted || n < 2 || !*f[1]) return;
    fprintf(stderr, "%s: %s\n", f[1], f[0]);
    if (!strcmp(f[0], "connect") && n >= 3) {
        Person* p = person(f[1]);
        Discord_Client_UpdateToken(&p->client, Discord_AuthorizationTokenType_Bearer, str(f[2]), on_token, NULL, p);
    } else if (!strcmp(f[0], "show") && n >= 9) {
        Person* p = find(f[1]);
        if (p) show(p, f, n);
    } else if (!strcmp(f[0], "clear")) {
        Person* p = find(f[1]);
        if (p) Discord_Client_ClearRichPresence(&p->client);
    } else if (!strcmp(f[0], "drop")) {
        drop(f[1]);
    }
}

int main(void) {
    setvbuf(stderr, NULL, _IOLBF, 0);
    key = getenv("KIMONO_DISCORD_KEY");
    if (!key || strlen(key) < 16) { fprintf(stderr, "KIMONO_DISCORD_KEY is missing.\n"); return 1; }
    signal(SIGPIPE, SIG_IGN);
    int port = getenv("PORT") ? atoi(getenv("PORT")) : 7480;

    int server = socket(AF_INET6, SOCK_STREAM, 0);
    int yes = 1, no = 0;
    setsockopt(server, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof yes);
    setsockopt(server, IPPROTO_IPV6, IPV6_V6ONLY, &no, sizeof no);
    struct sockaddr_in6 at = { 0 };
    at.sin6_family = AF_INET6;
    at.sin6_port = htons(port);
    at.sin6_addr = in6addr_any;
    if (bind(server, (struct sockaddr*)&at, sizeof at) || listen(server, 4)) { perror("listen"); return 1; }
    fprintf(stderr, "Kimono's Discord status, on port %d.\n", port);

    char buffer[MAX_LINE];
    size_t held = 0;
    for (;;) {
        struct pollfd fds[2] = { { server, POLLIN, 0 }, { portal, POLLIN, 0 } };
        poll(fds, portal >= 0 ? 2 : 1, 50);
        if (fds[0].revents & POLLIN) {
            int next = accept(server, NULL, NULL);
            /* The newest connection is the Portal: one that restarted replaces the old. */
            if (next >= 0) { if (portal >= 0) close(portal); portal = next; trusted = 0; held = 0; }
        } else if (portal >= 0 && (fds[1].revents & (POLLIN | POLLHUP | POLLERR))) {
            ssize_t got = recv(portal, buffer + held, sizeof buffer - held - 1, 0);
            if (got <= 0) { if (got == 0 || errno != EINTR) { close(portal); portal = -1; trusted = 0; held = 0; } }
            else {
                held += got;
                buffer[held] = 0;
                char* start = buffer;
                for (char* nl; (nl = strchr(start, '\n'));) { *nl = 0; command(start); start = nl + 1; if (portal < 0) break; }
                held = portal < 0 ? 0 : held - (start - buffer);
                memmove(buffer, start, held);
                /* A line that long is no command. */
                if (held >= sizeof buffer - 1) held = 0;
            }
        }
        Discord_RunCallbacks();
    }
}
