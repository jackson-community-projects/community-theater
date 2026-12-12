import type { createAWSCredentialsAndIdentityIdProvider } from "aws-amplify/adapter-core";

type Provider = ReturnType<typeof createAWSCredentialsAndIdentityIdProvider>;

// One instance per public render. Share the in-flight Cognito call as well
// as its result so parallel GraphQL queries and image signing don't race.
export function forGuestRender(provider: Provider): Provider {
  let pending: ReturnType<Provider["getCredentialsAndIdentityId"]> | undefined;
  return {
    getCredentialsAndIdentityId(options) {
      if (options.authenticated || options.tokens) {
        throw new Error("Staff sessions cannot use the guest provider.");
      }
      if (!pending || options.forceRefresh) {
        const request = provider.getCredentialsAndIdentityId(options);
        pending = request;
        request.catch(() => {
          if (pending === request) pending = undefined;
        });
      }
      return pending;
    },
    clearCredentialsAndIdentityId() {
      pending = undefined;
      return provider.clearCredentialsAndIdentityId();
    },
  };
}
