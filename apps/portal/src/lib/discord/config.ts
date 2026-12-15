import "server-only";

/** Kimono's Discord application (a public client: no secret). */
export const APP_ID = "1580036008488214531";
export const API = "https://discord.com/api/v10";

export const helperAddress = () => process.env.KIMONO_DISCORD_URL?.trim() || "";
export const helperKey = () => process.env.KIMONO_DISCORD_KEY?.trim() || "";
/** Discord is offered only where the server has the helper. */
export const available = () => Boolean(helperAddress() && helperKey());
