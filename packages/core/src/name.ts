/**
 * The one place the product's npm name lives. Working name, not final: Fernando picks the release name.
 * packages/cli/package.json "name" must match PACKAGE_NAME (a test checks it).
 */
export const PACKAGE_NAME = "agent-wrapped";
/** The command the package installs (its bin). */
export const COMMAND = "agentwrapped";
/** How people run it without installing. */
export const RUN = `bunx ${PACKAGE_NAME}`;
