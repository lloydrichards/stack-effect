import { readFileSync } from "node:fs";
import { violations } from "./directives.mjs";
import { files } from "./sources.mjs";

if (!files.length) throw new Error("No sources to check.");

for (const path of files) {
  for (const issue of violations(path, readFileSync(path, "utf8"))) {
    process.stderr.write(issue + "\n");
    process.exitCode = 1;
  }
}
