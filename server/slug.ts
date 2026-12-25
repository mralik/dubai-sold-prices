/** The part of an address that names a place: "Me'Aisem First" -> "meaisem-first". */
export const slugFor = (name: string): string => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
