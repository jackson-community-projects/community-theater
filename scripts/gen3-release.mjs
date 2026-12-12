// Native Git builds can receive an archive without Git metadata.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

const hash = createHash("sha256");
function add(path) {
  hash.update(path + "\0").update(readFileSync(path)).update("\0");
}
for (const dir of ["app", "components", "lib", "public", "scripts", "infra", "amplify"]) {
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  for (const file of entries.filter(e => e.isFile()).map(e => e.parentPath + "/" + e.name).sort()) {
    add(file);
  }
}
for (const file of ["package-lock.json", "next.config.ts", "amplify.jsonc"]) add(file);
console.log(hash.digest("hex").slice(0, 40));
