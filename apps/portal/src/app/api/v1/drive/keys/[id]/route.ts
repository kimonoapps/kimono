import { apiError, apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";
import { DriveKeyProblem, listKeys, renameKey, revokeKey } from "@/lib/drive/keys";

type Context = { params: Promise<{ id: string }> };

function keyFailure(error: unknown) {
  if (error instanceof DriveKeyProblem) return apiError(error.status, error.message);
  return apiError(400, "That didn't work.");
}

/** Renames a key: `{ name }`. */
export async function PATCH(request: Request, { params }: Context) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  if (user.key) return apiError(403, "A Drive key can't change your keys.");
  const read = await readJson(request);
  if ("response" in read) return read.response;
  try {
    renameKey(user.username, (await params).id, (read.body as { name?: unknown }).name);
    return apiJson({ keys: listKeys(user.username) });
  } catch (error) { return keyFailure(error); }
}

/** Revokes a key: it stops working at its next request. */
export async function DELETE(request: Request, { params }: Context) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  if (user.key) return apiError(403, "A Drive key can't revoke keys.");
  try {
    revokeKey(user.username, (await params).id);
    return apiJson({ keys: listKeys(user.username) });
  } catch (error) { return keyFailure(error); }
}
