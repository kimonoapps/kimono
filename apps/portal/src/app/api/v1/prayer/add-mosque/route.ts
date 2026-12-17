import { apiError, apiJson, apiUser, unauthorized } from "@/lib/api-v1";
import { masjidboxSuggestLink, prayer } from "@/lib/prayer";

export const dynamic = "force-dynamic";

/** Masjidbox's "Add your mosque" page, credited to Kimono Times: asked for when someone taps the button, never kept (it expires). Answers `{ url }`. */
export async function GET() {
  const user = await apiUser();
  if (!user) return unauthorized();
  return prayer(async () => {
    const url = await masjidboxSuggestLink();
    return url ? apiJson({ url }) : apiError(503, "Adding a mosque isn't available right now.");
  });
}
