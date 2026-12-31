import aliasFile from "./communityAliases.json";
import { DATA_MODE } from "./dataMode";

interface AliasEntry {
  values: string[];
  aliases: string[];
  projects?: string[];
}

export interface CommunityDefinition {
  name: string;
  values: string[];
  /** Project names, used when the master project is blank. */
  projects?: string[];
  aliases: string[];
}

/** Every community in the alias file, whatever the data mode. */
export const COMMUNITY_DEFINITIONS: CommunityDefinition[] = Object.entries(aliasFile as Record<string, AliasEntry>).map(([name, definition]) => ({ name, ...definition }));
export const COMMUNITIES: CommunityDefinition[] = DATA_MODE === "dld" ? COMMUNITY_DEFINITIONS : [];

const byName = new Map(COMMUNITY_DEFINITIONS.map((community) => [community.name.toLowerCase(), community.name]));

export function canonicalCommunity(input: string): string | null {
  const key = input.trim().toLowerCase();
  if (byName.has(key)) return byName.get(key)!;
  return COMMUNITY_DEFINITIONS.find((community) => community.aliases.includes(key))?.name ?? null;
}

export function communityValues(names: string[]): string[] {
  return [...new Set(names.flatMap((name) => COMMUNITY_DEFINITIONS.find((community) => community.name === name)?.values ?? []))];
}

export function communityProjects(names: string[]): string[] {
  return [...new Set(names.flatMap((name) => COMMUNITY_DEFINITIONS.find((community) => community.name === name)?.projects ?? []))];
}

/** Also everyday English: "the villa price in JVC" isn't about The Villa. The reader decides from the words around it (demoPlanner.ts). */
export const THE_VILLA = COMMUNITIES.some((community) => community.name === "The Villa") ? "The Villa" : null;

export const COMMUNITY_PATTERNS = COMMUNITIES.flatMap((community) =>
  [community.name, ...community.aliases].map((pattern) => ({ pattern: pattern.toLowerCase(), name: community.name })),
).filter(({ pattern }) => pattern !== THE_VILLA?.toLowerCase()).sort((a, b) => b.pattern.length - a.pattern.length);

/**
 * The areas each community's sales fall in, worked out from the data when the
 * Cloudflare build is prepared (data/cfPrepare.ts). Null when unknown.
 */
const communityAreaMap = (globalThis as { __COMMUNITY_AREAS__?: Record<string, string[]> }).__COMMUNITY_AREAS__ ?? null;

/** Every area that holds sales of these communities, or null if any is unknown. */
export function communityAreas(names: string[]): string[] | null {
  if (!communityAreaMap) return null;
  const areas: string[] = [];
  for (const name of names) {
    const list = communityAreaMap[name];
    if (!list) return null;
    areas.push(...list);
  }
  return [...new Set(areas)];
}
