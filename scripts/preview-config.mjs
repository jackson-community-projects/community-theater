import { readFileSync, writeFileSync } from "node:fs";
import { generateModelsSync } from "@aws-amplify/graphql-generator";
import { schema } from "../amplify/data/resource.ts";
import { nativeCatalog, previewCatalog } from "./preview-catalog.mjs";

const generated = generateModelsSync({ schema: schema.transform().schema, target: "introspection" });
const model = JSON.parse(generated["model-introspection.json"]);
const config = process.argv[3] === "--native"
  ? nativeCatalog(model)
  : previewCatalog(model, ...JSON.parse(readFileSync(0, "utf8")));
writeFileSync(process.argv[2], JSON.stringify(config), { flag: "wx" });
