import "server-only";
/**
 * Your Discord status, from your Kimono account: what you play in Music, Watch or Books, on any
 * device or the web, shown by the server rather than by each device.
 *
 * - link.ts: Discord linked once to the account (Discord's sign-in, finished here with PKCE), and
 *   which apps the status shows (Who sees what).
 * - helper.ts: the connection to Kimono's Discord helper (infra/compose/server/discord-status), which
 *   runs Discord's Social SDK, one client per linked account.
 * - card.ts: a Presence (lib/presence.ts, what each app has on) laid out as Discord's card.
 * - status.ts: everyone's status kept up to date.
 *
 * The helper is reached at KIMONO_DISCORD_URL (host:port) with KIMONO_DISCORD_KEY; without them
 * Discord isn't offered.
 */
export { changeDiscord, discordOf, DiscordProblem, finishLink, linkUrl, unlinkDiscord, type DiscordLink } from "./link";
export { nudge, startDiscordStatus } from "./status";
