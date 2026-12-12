import { readFileSync, writeFileSync } from "node:fs";
import { generateModelsSync } from "@aws-amplify/graphql-generator";
import { schema } from "../amplify/data/resource.ts";
import { previewCatalog } from "./preview-catalog.mjs";

const [catalog, staff] = JSON.parse(readFileSync(0, "utf8"));
const generated = generateModelsSync({ schema: schema.transform().schema, target: "introspection" });
const model = JSON.parse(generated["model-introspection.json"]);
const config = previewCatalog(model, catalog, staff);
writeFileSync(process.argv[2], JSON.stringify(config), { flag: "wx" });
