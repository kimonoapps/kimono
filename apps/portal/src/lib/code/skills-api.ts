import { apiJson, type ApiUser } from "@/lib/api-v1";
import { db } from "@/lib/code";
import { developerMode } from "@/lib/developer";
import { skillsOf, type SkillViewer } from "./skills";

/** Owners and admins can change or take down anyone's published skill. */
export const skillViewer = (user: ApiUser): SkillViewer => ({ username: user.username, admin: user.role === "owner" || user.role === "admin", developer: developerMode(user.username) });

/** The catalog as this person has it, and whether they're an admin. Everyone in developer mode may publish their own. */
export const skillsCatalog = (user: ApiUser) => apiJson({ skills: skillsOf(db(), skillViewer(user)), admin: skillViewer(user).admin });
