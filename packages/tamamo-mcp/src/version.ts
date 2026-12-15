/** Kept equal to package.json's version by a test; sent with every API call as the client name. */
export const VERSION = '0.1.1';

/**
 * Who is calling, on every request this server makes. Tamamo's API logs can then tell calls made
 * through the MCP server apart from a game's own server calls with the same key.
 */
export const CLIENT_NAME = `tamamo-mcp/${VERSION}`;
