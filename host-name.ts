// A host's name, for pages and the server alike.

/** What a person calls it: the host without its user. */
export const hostName = (host: string): string => host.split("@").at(-1) ?? host;
