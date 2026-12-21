import { recordStaff } from "@/lib/monitoring";
import { createHash } from "node:crypto";

import { cache } from "react";
import { forGuestRender } from "./guest-provider";
import { cookies } from "next/headers";
import {
  createAWSCredentialsAndIdentityIdProvider,
  createKeyValueStorageFromCookieStorageAdapter,
  createUserPoolsTokenProvider,
  runWithAmplifyServerContext,
  type CookieStorage,
} from "aws-amplify/adapter-core";
import { fetchAuthSession, fetchUserAttributes } from "aws-amplify/auth/server";

import { amplifyConfig } from "@/lib/amplify/runtime-config";
import { resolveAvatarUrl } from "@/lib/auth/profile";
import { isE2ETestMode } from "@/lib/e2e/config";

const config = amplifyConfig;

type CookieStore = Awaited<ReturnType<typeof cookies>>;

type StaffSession = {
  avatarPreference: "uploaded" | "gravatar" | "initials";
  avatarUrl: string | null;
  displayName: string | null;
  email: string | null;
  gravatarUrl: string | null;
  groups: string[];
  isAdmin: boolean;
  isAuthenticated: boolean;
  isOwner: boolean;
  uploadedAvatarUrl: string | null;
};

export type StaffDirectoryUser = {
  createdAt: Date | null;
  displayName: string | null;
  email: string | null;
  enabled: boolean;
  isOwner: boolean;
  status: string | null;
  username: string;
};

function createCookieStorageAdapter(store: CookieStore): CookieStorage.Adapter {
  return {
    getAll() {
      return store.getAll().map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
      }));
    },
    get(name) {
      const cookie = store.get(name);

      if (!cookie) {
        return undefined;
      }

      return {
        name: cookie.name,
        value: cookie.value,
      };
    },
    set(name, value, options) {
      store.set(name, value, options);
    },
    delete(name) {
      store.delete(name);
    },
  };
}

function createReadOnlyCookieStorageAdapter(
  store: CookieStore
): CookieStorage.Adapter {
  return {
    getAll() {
      return createCookieStorageAdapter(store).getAll();
    },
    get(name) {
      return createCookieStorageAdapter(store).get(name);
    },
    // Server component renders can read request cookies, but Next.js only allows
    // emitting Set-Cookie headers from server actions or route handlers.
    set() {},
    delete() {},
  };
}

function createEmptyCookieStorageAdapter(): CookieStorage.Adapter {
  return {
    getAll() {
      return [];
    },
    get() {
      return undefined;
    },
    set() {},
    delete() {},
  };
}

export async function runWithAuthServerContext<Result>(
  operation: Parameters<typeof runWithAmplifyServerContext<Result>>[2]
) {
  const cookieStore = await cookies();

  if (!config.Auth) {
    throw new Error("Amplify Auth is not configured.");
  }

  const keyValueStorage = createKeyValueStorageFromCookieStorageAdapter(
    createReadOnlyCookieStorageAdapter(cookieStore)
  );

  return runWithAmplifyServerContext(
    config,
    {
      Auth: {
        tokenProvider: createUserPoolsTokenProvider(config.Auth, keyValueStorage),
        credentialsProvider: createAWSCredentialsAndIdentityIdProvider(
          config.Auth,
          keyValueStorage
        ),
      },
    },
    operation
  );
}

// React discards this cache after each server render. Staff contexts above
// always use their own cookies and never access this provider.
const guestAuthForRender = cache(() => {
  if (!config.Auth) {
    throw new Error("Amplify Auth is not configured.");
  }

  const storage = createKeyValueStorageFromCookieStorageAdapter(
    createEmptyCookieStorageAdapter()
  );
  return {
    tokenProvider: createUserPoolsTokenProvider(config.Auth, storage),
    credentialsProvider: forGuestRender(
      createAWSCredentialsAndIdentityIdProvider(config.Auth, storage)
    ),
  };
});

export async function runWithGuestServerContext<Result>(
  operation: Parameters<typeof runWithAmplifyServerContext<Result>>[2]
) {
  return runWithAmplifyServerContext(config, { Auth: guestAuthForRender() }, operation);
}

function readGroupsFromSession(session: Awaited<ReturnType<typeof fetchAuthSession>>) {
  const tokenGroups =
    session.tokens?.accessToken.payload["cognito:groups"] ??
    session.tokens?.idToken?.payload["cognito:groups"];

  if (!Array.isArray(tokenGroups)) {
    return [];
  }

  return tokenGroups.filter((group): group is string => typeof group === "string");
}

function readDisplayNameFromSession(
  session: Awaited<ReturnType<typeof fetchAuthSession>>
) {
  const name = session.tokens?.idToken?.payload.name;
  const givenName = session.tokens?.idToken?.payload.given_name;
  const familyName = session.tokens?.idToken?.payload.family_name;

  if (typeof name === "string" && name.trim()) {
    return name.trim();
  }

  const fullName = [givenName, familyName]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ")
    .trim();

  return fullName || null;
}

function createGravatarUrl(email: string | null) {
  if (!email) {
    return null;
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (!normalizedEmail) {
    return null;
  }

  const hash = createHash("md5").update(normalizedEmail).digest("hex");

  return `https://www.gravatar.com/avatar/${hash}?d=404&s=256`;
}

export async function requireStaffAdmin() {
  const session = await getStaffSession();
  if (!session.isAuthenticated || !session.isAdmin) throw new Error("Staff access required");
}

function signedOut(): StaffSession {
  return {
    avatarPreference: "initials",
    avatarUrl: null,
    displayName: null,
    email: null,
    gravatarUrl: null,
    groups: [],
    isAdmin: false,
    isAuthenticated: false,
    isOwner: false,
    uploadedAvatarUrl: null,
  };
}

// Next can render the layout and page concurrently. Share auth within one render only.
export const getStaffSession = cache(async function getStaffSession(): Promise<StaffSession> {
  if (process.env.NEXT_PUBLIC_GEN3_STAGE === "preview") return signedOut();
  if (isE2ETestMode()) {
    return {
      avatarPreference: "initials",
      avatarUrl: null,
      displayName: "E2E Admin",
      email: "e2e-admin@example.com",
      gravatarUrl: null,
      groups: ["ADMINS", "OWNERS"],
      isAdmin: true,
      isAuthenticated: true,
      isOwner: true,
      uploadedAvatarUrl: null,
    };
  }

  let stage: "session" | "attributes" = "session";
  try {
    return await runWithAuthServerContext(async (contextSpec) => {
      const session = await fetchAuthSession(contextSpec);
      const groups = readGroupsFromSession(session);
      if (!session.tokens?.accessToken) return signedOut();
      stage = "attributes";
      const userAttributes = await fetchUserAttributes(contextSpec);
      const email =
        userAttributes.email ?? session.tokens?.idToken?.payload.email;
      const resolvedEmail = typeof email === "string" ? email : null;
      const displayName =
        userAttributes.name?.trim() || readDisplayNameFromSession(session);
      const uploadedAvatarUrl =
        userAttributes.picture?.trim() || userAttributes.profile?.trim() || null;
      const gravatarUrl = createGravatarUrl(resolvedEmail);
      const avatarUrl = resolveAvatarUrl({
        uploadedAvatarUrl,
        gravatarUrl,
      });
      const avatarPreference = uploadedAvatarUrl
        ? "uploaded"
        : avatarUrl
          ? "gravatar"
          : "initials";
      const isOwner =
        groups.includes("OWNERS") || userAttributes["custom:isOwner"] === "true";

      return {
        avatarPreference,
        avatarUrl,
        displayName,
        email: resolvedEmail,
        gravatarUrl,
        groups,
        isAdmin: groups.includes("ADMINS"),
        isAuthenticated: Boolean(session.tokens?.accessToken),
        isOwner,
        uploadedAvatarUrl,
      };
    });
  } catch (error) {
    if (!(error instanceof Error && error.name === "UserUnAuthenticatedException")) {
      recordStaff(stage, "failure", error);
    }
    return signedOut();
  }
});
