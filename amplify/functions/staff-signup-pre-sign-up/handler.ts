import type { PreSignUpTriggerHandler } from "aws-lambda";

import { STAFF_INVITE_METADATA_KEYS } from "../../../lib/auth/staff-invite-constants";
import {
  isStaffInviteExpired,
  readInvitePayloadFromClientMetadata,
  verifyStaffInviteSignature,
} from "../../../lib/auth/staff-invite";

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export const handler: PreSignUpTriggerHandler = async (event) => {
  const secret = process.env.STAFF_SIGNUP_SECRET;

  if (!secret) {
    throw new Error("Missing STAFF_SIGNUP_SECRET.");
  }

  const email = event.request.userAttributes.email ?? event.userName;
  const clientMetadata = {
    ...event.request.validationData,
    ...event.request.clientMetadata,
  };

  const payload = readInvitePayloadFromClientMetadata(clientMetadata);
  const signature = clientMetadata[STAFF_INVITE_METADATA_KEYS.signature];

  if (!payload || !signature) {
    throw new Error(
      "No invite metadata found in signUp request. Ensure the sign-up form passes staffInviteEmail, staffInviteExpiresAt, and staffInviteSignature in clientMetadata."
    );
  }

  if (payload.email !== normalizeEmail(email)) {
    throw new Error("Invite email does not match the signing-up user.");
  }

  if (isStaffInviteExpired(payload.expiresAt)) {
    throw new Error(
      `Staff invite has expired. (expiresAt=${payload.expiresAt}, now=${new Date().toISOString()})`
    );
  }

  if (!verifyStaffInviteSignature(payload, signature, secret)) {
    throw new Error("Invite signature verification failed.");
  }

  event.response.autoConfirmUser = true;
  event.response.autoVerifyEmail = true;
  event.response.autoVerifyPhone = false;

  return event;
};
