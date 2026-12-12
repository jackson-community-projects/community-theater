import { mediaPrefixes, previewBucket } from "../lib/amplify/media.mjs";
// Public client identifiers only. Validate these pins against live CDK outputs
// during backend changes without giving frontend builds AWS stack access.
const pins = {
  CatalogId: "pb6x3euqfbd6na5kdresftbfqq",
  CatalogUrl: "https://6fn3fib6cjcjtoestaiegwlgjm.appsync-api.us-east-2.amazonaws.com/graphql",
  GuestPool: "us-east-2:dfa99727-f92b-4fe0-a3b3-43c2083ca639",
  StaffPool: "us-east-2_T8510HPCM",
  StaffClient: "3p0mgivfkvci2st77bgajnl3qm",
  MediaBucket: previewBucket,
};

export function previewCatalog(model, stack, staff) {
  const directory = Object.fromEntries(staff.Outputs.map(o => [o.OutputKey, o.OutputValue]));
  const outputs = Object.fromEntries(stack.Outputs.map(o => [o.OutputKey, o.OutputValue]));
  if (!staff.StackId.startsWith("arn:aws:cloudformation:us-east-2:704834316561:stack/CommunityTheaterDirectory/") ||
      !["CREATE_COMPLETE", "UPDATE_COMPLETE"].includes(staff.StackStatus) ||
      !staff.EnableTerminationProtection ||
      directory.StaffPool !== outputs.StaffPool || directory.StaffClient !== outputs.StaffClient ||
      !stack.StackId.startsWith("arn:aws:cloudformation:us-east-2:704834316561:stack/CommunityTheaterData/") ||
      !["CREATE_COMPLETE", "UPDATE_COMPLETE"].includes(stack.StackStatus) ||
      !stack.EnableTerminationProtection ||
      Object.entries(pins).some(([key, value]) => outputs[key] !== value)) {
    throw new Error("Unexpected client configuration or stack. Refusing deployment.");
  }
  return nativeCatalog(model);
}

export function nativeCatalog(model) {
  if (!model?.models) throw new Error("Missing GraphQL models");
  const outputs = pins;
  return {
    version: "1.4",
    auth: {
      aws_region: "us-east-2",
      user_pool_id: outputs.StaffPool,
      user_pool_client_id: outputs.StaffClient,
      identity_pool_id: outputs.GuestPool,
      unauthenticated_identities_enabled: true,
      username_attributes: ["email"],
      standard_required_attributes: ["email"],
      user_verification_types: ["email"],
      groups: [{ ADMINS: { precedence: 0 } }, { OWNERS: { precedence: 1 } }],
      mfa_configuration: "OPTIONAL",
      mfa_methods: ["TOTP"],
      password_policy: {
        min_length: 8, require_lowercase: true, require_numbers: true,
        require_symbols: true, require_uppercase: true,
      },
    },
    data: {
      aws_region: "us-east-2",
      url: outputs.CatalogUrl,
      default_authorization_type: "AMAZON_COGNITO_USER_POOLS",
      authorization_types: ["AWS_IAM"],
      model_introspection: model,
    },
    storage: {
      aws_region: "us-east-2",
      bucket_name: outputs.MediaBucket,
      buckets: [{
        name: "theaterMedia",
        aws_region: "us-east-2",
        bucket_name: outputs.MediaBucket,
        paths: Object.fromEntries(mediaPrefixes.map(prefix => [`${prefix}/*`, { guest: ["get"] }])),
      }],
    },
  };
}
