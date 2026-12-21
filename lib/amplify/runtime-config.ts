import { parseAmplifyConfig } from "aws-amplify/utils";

// Native builds generate this from the CDK schema. Tests use an isolated fixture.
import outputs from "@/amplify_outputs.json";

export const amplifyOutputs = outputs;
export const amplifyConfig = parseAmplifyConfig(outputs);
export const amplifyAuthConfig = outputs.auth;
export const amplifyStorageConfig = outputs.storage;
