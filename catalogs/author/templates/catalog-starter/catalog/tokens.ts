// Stack Effect resolves tokens in every file it creates, including this
// project's own definitions. Building the token text at runtime keeps it
// intact until a consumer creates a project from your catalog.
const token = (name: string) => `{{${name}}}`;

/** Where the consumer's target lives, for example `apps/app-demo`. */
export const targetPath = token("stack:targetPath");

/** The target's package name, for example `app-demo`. */
export const packageName = token("stack:packageName");
