import "server-only";

import { identityRequest, identityUserId } from "./directory";
import { identityOrigin } from "./impersonation";

/*
 * 二 Two-step sign-in: a code from an authenticator app asked for after the
 * password. The identity provider keeps the methods and asks for them when
 * someone signs in (its sign-in flow skips the step for anyone without one).
 * It sets a method up on its own page, which wears Kimono's look; Kimono
 * lists them and takes them away.
 */
export type TwoStepKind = "totp" | "webauthn" | "static" | "duo" | "sms" | "email";
export type TwoStepMethod = { kind: TwoStepKind; id: string; name: string; created: number | null; used: number | null };

const kinds: Record<string, TwoStepKind> = {
  totpdevice: "totp", webauthndevice: "webauthn", staticdevice: "static", duodevice: "duo", smsdevice: "sms", emaildevice: "email",
};
type Device = { pk: string | number; name?: string; confirmed?: boolean; meta_model_name?: string; created?: string; last_used?: string | null };
const time = (text?: string | null) => { const at = text ? Date.parse(text) : NaN; return Number.isNaN(at) ? null : at; };

/** Someone's methods, confirmed ones only: a setup left halfway asks for nothing. */
export async function twoStepMethods(username: string): Promise<TwoStepMethod[]> {
  const user = await identityUserId(username);
  const response = await identityRequest(`/api/v3/authenticators/admin/all/?user=${user}`);
  const devices = await response.json() as Device[];
  return devices.flatMap((device) => {
    const kind = kinds[device.meta_model_name?.split(".").pop() ?? ""];
    if (!kind || device.confirmed === false) return [];
    return [{ kind, id: String(device.pk), name: device.name?.trim() || "", created: time(device.created), used: time(device.last_used) }];
  });
}

/** Takes one of someone's methods away; only one of their own. */
export async function removeTwoStep(username: string, kind: string, id: string): Promise<boolean> {
  const mine = (await twoStepMethods(username)).find((method) => method.kind === kind && method.id === id);
  if (!mine) return false;
  await identityRequest(`/api/v3/authenticators/admin/${mine.kind}/${encodeURIComponent(mine.id)}/`, { method: "DELETE" });
  return true;
}

/** Where an authenticator app is set up: the identity provider's own setup page. */
export function twoStepSetupUrl(): string | null {
  const origin = identityOrigin();
  if (!origin) return null;
  return `${origin}/if/flow/default-authenticator-totp-setup/`;
}
