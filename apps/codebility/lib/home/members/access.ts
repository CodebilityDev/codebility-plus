import { AuthorizationError } from "@/lib/global/authorize";
import { getAccess } from "@/lib/global/permissions";

export async function requireMemberAdmin(): Promise<void> {
  const { roleId, hasFullAccess } = await getAccess();

  if (!hasFullAccess || roleId !== 1) {
    throw new AuthorizationError(
      "forbidden",
      "Forbidden: member management requires the admin role",
    );
  }
}
