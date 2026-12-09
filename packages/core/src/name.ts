/**
 * The one place the product's npm name lives.
 * packages/cli/package.json "name" must match PACKAGE_NAME (a test checks it).
 */
export const PACKAGE_NAME = "ai-agent-wrapped";
/** The legacy short command alias the package also installs alongside PACKAGE_NAME. */
export const COMMAND = "agentwrapped";
/** How people run it without installing. */
export const RUN = `npx ${PACKAGE_NAME}`;
