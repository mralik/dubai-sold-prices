// Projects whose towers the Land Department lists without a project name.
//
// People look for "Shoreline Apartments", but the official sales name only the
// tower, such as "Al Basri". The importer fills in the project for exactly these
// towers, and only where the official project name is blank. The grouping is ours,
// and the project's page says so.

export interface ProjectGroup {
  name: string;
  /** The official area. */
  area: string;
  /** Official building names, in lower case. */
  buildings: string[];
  /** Other names people use for the project. */
  aliases: string[];
}

export const PROJECT_GROUPS: ProjectGroup[] = [{
  name: "Shoreline Apartments",
  area: "Palm Jumeirah",
  // The twentieth, Al Das, has no home sales in the official file.
  buildings: [
    "al basri", "al dabas", "al khudrawi", "al hatimi", "al haseer b7", "al nabat b8", "al msalli", "al habool", "al sarrood", "al anbara",
    "al hallawi", "al tamr", "al shahla", "abu keibal", "jash hamad - b18", "jash falqa", "al hamri", "al sultana", "al khushkar",
  ],
  aliases: ["Shoreline", "Shorelines", "Shoreline Residences", "Shorelines Apartments"],
}];

export const isProjectGroup = (name: string, area: string): boolean => PROJECT_GROUPS.some((group) => group.area === area && group.name === name);
