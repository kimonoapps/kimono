import { developerMode, setDeveloperMode } from "@/lib/developer";
import { apiError, apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";

/** Developer mode, for the signed-in person: `{ on }`. */
export async function GET() {
  const user = await apiUser();
  if (!user) return unauthorized();
  return apiJson({ on: developerMode(user.username) });
}

/** Turns developer mode on or off: `{ on: boolean }`. */
export async function PUT(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const on = (read.body as { on?: unknown } | null)?.on;
  if (typeof on !== "boolean") return apiError(400, "Say whether developer mode is on.");
  setDeveloperMode(user.username, on);
  return apiJson({ on });
}
