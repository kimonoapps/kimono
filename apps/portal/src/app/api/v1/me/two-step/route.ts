import { apiJson, apiUser, failure, unauthorized } from "@/lib/api-v1";
import { twoStepMethods, twoStepSetupUrl } from "@/lib/two-step";

/** The signed-in person's two-step sign-in methods, and where an authenticator app is set up. */
export async function GET() {
  const user = await apiUser();
  if (!user) return unauthorized();
  try {
    return apiJson({ methods: await twoStepMethods(user.username), setup: twoStepSetupUrl() });
  } catch (error) {
    return failure(error, "Your sign-in methods could not be listed.");
  }
}
