"use server";

import { managedStaffDirectory } from "@/lib/auth/managed-directory";
import { revalidatePath } from "next/cache";

import { getStaffSession } from "@/lib/auth/server";

export type StaffInviteActionState = {
  email?: string;
  error?: string;
  sent?: boolean;
};

export async function createStaffInviteFromSettingsAction(
  _previousState: StaffInviteActionState,
  formData: FormData
): Promise<StaffInviteActionState> {
  const session = await getStaffSession();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!session.isAuthenticated || !session.isAdmin || !session.isOwner) {
    return { email, error: "Only owners can invite staff." };
  }

  try {
    await managedStaffDirectory({ action: "invite", email });
    revalidatePath("/admin/settings");
    return { email, sent: true };
  } catch {
    return { email, error: "Invitation failed. Check the email and existing staff list before retrying." };
  }
}

export async function changeStaffAccess(action: "disable" | "enable", username: string) {
  if (action !== "disable" && action !== "enable") throw new Error("Invalid action");
  await managedStaffDirectory({ action, username });
  revalidatePath("/admin/settings");
}

export async function setStaffOwnerStatusAction(username: string, isOwner: boolean) {
  await managedStaffDirectory({ action: isOwner ? "promote" : "demote", username });
  revalidatePath("/admin/settings");
}
