// Loaded with `node --import` by `npm test`: lets node:test run the TypeScript
// sources directly, resolving the "@/..." alias from tsconfig.json.
process.env.JITI_TSCONFIG_PATHS = "true";
process.env.JITI_JSX = "true";
await import("jiti/register");
// jiti turns JSX into React.createElement(...), for tests that render a component
globalThis.React = (await import("react")).default;
