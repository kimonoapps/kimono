import { apiError, apiJson, apiUser, crossSite, readJson, unauthorized } from "@/lib/api-v1";
import { db, drive, DriveProblem, nodeFor } from "@/lib/drive";
import { listKeys, mintKey } from "@/lib/drive/keys";

/** The keys you have given out, and what folder each one writes to. */
export async function GET() {
  const user = await apiUser();
  if (!user) return unauthorized();
  if (user.key) return apiError(403, "A Drive key can't look at your keys.");
  return apiJson({ keys: listKeys(user.username) });
}

/**
 * A new key for a program that keeps one folder up to date: `{ name, folder }`.
 * The key itself is in the answer and nowhere else afterwards, so it is shown
 * once and then only its hash is kept.
 */
export async function POST(request: Request) {
  const refused = crossSite(request);
  if (refused) return refused;
  const user = await apiUser();
  if (!user) return unauthorized();
  if (user.key) return apiError(403, "A Drive key can't make more keys.");
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const body = read.body as { name?: unknown; folder?: unknown };
  return drive(() => {
    if (typeof body.folder !== "string" || !body.folder) throw new DriveProblem("Say which folder the key writes to.");
    const folder = nodeFor(db(), body.folder, user.username, "editor");
    if (folder.kind !== "folder") throw new DriveProblem("A key writes to a folder, not a file.");
    const { key, token } = mintKey(user.username, body.name, folder.id);
    return apiJson({ key, token }, 201);
  });
}
