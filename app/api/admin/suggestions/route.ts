import { getAdminSuggestions } from "@/lib/admin/service";
import { createAdminGetHandler } from "@/lib/admin/route-handler";

export const GET = createAdminGetHandler(() => getAdminSuggestions());
