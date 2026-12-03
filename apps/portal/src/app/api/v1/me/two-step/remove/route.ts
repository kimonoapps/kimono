import { verifyIdentityPassword } from "@/lib/directory";
import { apiError, apiJson, apiUser, crossSite, failure, readJson, unauthorized } from "@/lib/api-v1";
import { removeTwoStep } from "@/lib/two-step";

/** Takes one of the signed-in person's methods away, with their password: `{ kind, id, password }`. */
export async function POST(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const { kind, id, password } = (read.body ?? {}) as { kind?: unknown; id?: unknown; password?: unknown };
  if (typeof kind !== "string" || typeof id !== "string" || typeof password !== "string") return apiError(400, "Say which one, with your password.");
  try {
    if (!await verifyIdentityPassword(user.username, password)) return apiError(403, "That isn't your password.");
    if (!await removeTwoStep(user.username, kind, id)) return apiError(404, "That one is already gone.");
    return apiJson({ removed: true });
  } catch (error) {
    return failure(error, "It couldn't be removed. Try again in a moment.");
  }
}
