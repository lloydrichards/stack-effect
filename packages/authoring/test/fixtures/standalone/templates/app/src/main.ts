import { greet } from "./greeting";

const name = `${"{{stack:targetName}}"}`;
greet(name);
// Passed through for other template engines: ${{ github.ref }} and {{projectName}}.
