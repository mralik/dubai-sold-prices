// The built-in question reader: free, rule-based, and the one the live site uses.
// When it's unsure of the wording, the live site asks an AI model for help (assist.ts).
// With a Claude API key set, Claude reads most questions instead (claudePlanner.ts).

import { AREAS, AREA_PATTERNS, EVERYDAY_NAMES, isRentOnlyArea } from "./areas";
import { COMMUNITIES, COMMUNITY_PATTERNS, THE_VILLA } from "./communities";
import { addMonths, defaultDateRange, monthLongLabel, type QueryPlan } from "./plan";
import { DATA_INFO } from "./dataMode";
import { MAX_SIDES, type Limits } from "./limits";
import { displayName } from "./displayName";
import { buildingLabel, buildingName, findExactBuildings, findPartialBuilding, findSimilarBuildings, tidyName, type Building, type Span } from "./buildings";

const DATA_END = DATA_INFO.to;

const NUMBER_WORDS: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5" };

/** The page shows links to the estimates under this (web/src/components/States.tsx). */
export const MORTGAGE_REASON = "Search can't answer mortgage questions, because the records don't say how a buyer paid. This site does estimate how many ready homes were bought with a mortgage.";

const UNSUPPORTED: [RegExp, string][] = [
  [/\b(predict|prediction|forecast|will .*\b(rise|fall|go up|go down|increase|drop)|next year|in the future)\b/, "I can only report past sales and rents, not predict the future."],
  [/\b(?:mortgag\w*|loans?|cash (?:buy(?:er|ing)s?|purchases?|sales?|deals?|transactions?)|all[- ]cash|(?:pay|pays|paid|paying|buy|buying|bought|purchased) (?:in |with |by |for )?cash)\b/, MORTGAGE_REASON],
  [/\bgift\b/, "This data only covers sales transactions."],
  [/\b(buy|invest|good investment|should i)\b/, "I can show past sale prices, but I can't give investment advice."],
  [/\b(service charges?|maintenance (?:charges?|fees?)|fees?)\b/, "This data only covers sale prices and rents, not fees or charges."],
  [/\bwho\s+(?:bought|buys|sold|sells|owns?|is (?:buying|selling))\b/, "The sales records don't identify buyers, sellers or owners."],
];

/** Topics that often come up next to a home or a place name. Checked with place names taken out. */
const DECLINES: [RegExp, string | ((phrase: string) => string)][] = [
  [/\b(?:outlook|crash(?:ing)?|bubble|projected|projections?|going forward|expected (?:price|rent|growth|increase|return)s?|(?:over|in|within) the (?:next|coming) (?:\w+ )?(?:months?|years?|decades?)|next (?:month|quarter|decade|few|\d+|two|three|five|ten)\b|coming years?|what will\b|will (?:it|they|prices?|rents?|homes?|villas?|apartments?|flats?)\b)/, "I can only report past sales and rents, not predict the future."],
  // "Changed in 5 years" looks back. "Cost in 5 years" doesn't.
  [/^(?!.*\b(?:changed?|risen|rose|gone|moved|last|past|have|has|did|trend)\b).*\bin (?:\d+|two|three|four|five|ten) years?\b/, "I can only report past sales and rents, not predict the future."],
  [/\b(?:good idea|good time|right time|worth (?:buying|investing)|better to (?:buy|sell|wait|invest)|wise to|smart to|recommend)\b/, "I can show past sale prices, but I can't give investment advice."],
  [/\b(?:abu dhabi|sharjah|ajman|ras al khaimah|fujairah|umm al quwain|al ain|doha|qatar|riyadh|jeddah|saudi|bahrain|manama|kuwait|muscat|oman|london|paris|new york|istanbul|mumbai|india|uk)\b/, (phrase) => `This data only covers Dubai, so I can't answer about "${phrase}".`],
  [/\b(?:per night|a night|nightly|airbnb|holiday (?:homes?|lets?|rentals?))\b/, "I can only answer about one-year rent contracts, not short stays."],
  [/\bhow (?:do|can|to|should) (?:i |we |you )?(?:list|sell|register|transfer|apply|advertise|rent out|evict|negotiate)\b|\bhow long (?:do|does|did|will|would|to)\b/, "I can only show past sales and rents, not how to buy, sell or let a home."],
  [/\b(?:dewa|electricity|water bills?|utilit(?:y|ies)|(?:district )?cooling (?:charges?|costs?|fees?|bills?|system)|chiller|internet|heat(?:ed|ing)|how (?:big|large|spacious)|(?:average|typical|usual) size|what sizes?\b|sizes? (?:is|are|does|do|of (?:an?|the))\b|noise|noisy|snagging|process|paperwork|documents?|contractors?|lawyers?|legal|disputes?|complaints?|my agent|banks?|interest rates?|swimming|neighbou?rs?|pets?|dogs?|gold|when (?:will|is|does)|(?:monthly )?bills?|furnishing|furniture|renovat\w+|refurbish\w*|fit[\s-]?out|moving costs?|insurance|down ?payments?|deposits?|commissions?|tax(?:es)?|vat|golden visas?|visas?|residency|population|foreigners?|expats?|parking spaces?|parking|traffic|crime|safe|safety|weather|climate|restaurants?|cafes?|nightlife|hotels?(?! (?:apart|flat|unit))|jobs?|salar(?:y|ies)|developers?|builders?|who (?:builds?|built|developed)|schools?|nurser(?:y|ies)|hospitals?|clinics?|metro(?: stations?)?|bus(?:es)?|gyms?|pools?|malls?|supermarkets?)\b/, (phrase) => `This data only covers home sales and rents, so I can't answer about "${phrase}".`],
];
/** "A 1-bed near the metro" is still about a home. The reader says it left those words out. */
const NEARBY = /\b(?:near(?:by)?|close to|next to|beside|opposite|by|with|without|walking distance (?:to|from|of)|minutes? (?:to|from))\s+(?:(?:a|an|the|its?|good|own|private|free|covered)\s+){0,2}(?:schools?|nurser(?:y|ies)|hospitals?|clinics?|metro(?: stations?)?|bus(?:es)?|gyms?|(?:swimming )?pools?|malls?|supermarkets?|parks?|parking(?: spaces?)?|restaurants?|cafes?|water)\b/g;

function declineReason(masked: string): string | null {
  const q = masked.replace(NEARBY, blank);
  for (const [pattern, reason] of DECLINES) {
    const match = pattern.exec(q);
    if (match) return typeof reason === "string" ? reason : reason(match[0].trim());
  }
  return null;
}

const RENT_WORD = String.raw`(?:rents?|rentals?|rented|renting|leases?|leased|leasing|ejari|tenanc(?:y|ies)|tenants?)`;
const RENT_TERMS = new RegExp(String.raw`\b(?:(?:yearly|annual|monthly)\s+)?${RENT_WORD}\b(?:\s+(?:contracts?|agreements?|prices?|rates?|values?|income)\b)?`, "g");
const YIELD_TERMS = /\b(?:(?:yearly|annual|gross|net|rental)\s+)*(?:yields?|roi|return on investment|rental returns?)\b/g;
/** Words that only mean something once a question is about rent. */
const RENT_EXTRAS = /\b(?:(?:a|per)\s+(?:year|annum|month)|(?:new|renew(?:ed|s|als?|ing)?)(?:\s+(?:contracts?|agreements?))?|contracts?|agreements?|monthly(?!\s+trend)|increas(?:e|ed|es|ing)|decreas(?:e|ed|es|ing)|rose|rise|dropped|gone (?:up|down))\b/g;
/** Questions with a sale word get a sales answer, which shows the rent and yield beside it. */
const SALE_WORDS = /\b(?:sales?|sold|sells?|selling|sale prices?)\b|\bprices?\s+(?:and|&|or|vs\.?|versus)\s+(?:the\s+)?rents?\b|\brents?\s+(?:and|&|or|vs\.?|versus)\s+(?:the\s+)?prices?\b/;

const RENT_UNSUPPORTED: [RegExp, string][] = [
  [/\b(?:short[\s-]?(?:term|let|stay)s?|holiday (?:homes?|lets?|rentals?)|airbnb|daily|nightly|weekly)\b/, "I can only answer about one-year rent contracts, not short stays."],
  [/\b(?:rera|rent (?:cap|calculator|index)|evict\w*|(?:allowed|legal|maximum|max) (?:rent )?increase|(?:increase|raise) (?:my|the) rent|my (?:rent|landlord))\b/, "I can show what homes rented for, but not how much a rent may go up. Dubai Land Department's rental index answers that."],
  [/\b(?:bed ?spaces?|partitions?|shar(?:ed|ing)|rooms? (?:for|to) rent|rent (?:for )?a room|labou?r camps?|staff accommodation)\b/, "I can only answer about whole homes, not rooms or shared spaces."],
  [/\bnet\s+(?:rental\s+)?(?:yields?|returns?|roi)\b/, "I can't work out a net yield, because the records don't cover repairs, empty months and other costs. Ask for the gross yield instead. Some building pages also show a yield after service charges."],
];

/** Whether a question is about rent or yield. Null for sales, including "sale price and rent". */
function rentTopic(q: string): "rent" | "yield" | null {
  if (new RegExp(YIELD_TERMS.source).test(q)) return "yield";
  if (mentionsRent(q)) return SALE_WORDS.test(q) ? null : "rent";
  return readRent(q) || readRentLimit(q) ? "rent" : null;
}
const mentionsRent = (q: string) => new RegExp(RENT_TERMS.source).test(q);
const blankAllRentWords = (q: string) => [YIELD_TERMS, RENT_TERMS, RENT_EXTRAS].reduce((text, pattern) => text.replace(pattern, blank), q);
const blankRentWords = (q: string) => (mentionsRent(q) || new RegExp(YIELD_TERMS.source).test(q) ? blankAllRentWords(q) : q);

/** The rent facts of a question, with place names taken out first. */
export function rentQuestion(question: string): { asked: boolean; topic: "rent" | "yield" | null; monthly: boolean; namesPrice: boolean } {
  const q = maskPlaceNames(tidyQuestion(question));
  const topic = rentTopic(q);
  return { asked: topic !== null || mentionsRent(q), topic, monthly: /\b(?:(?:a|per) month|monthly)\b/.test(q) && !/\bmonthly trend\b/.test(q), namesPrice: /\bprices?\b/.test(blankRentWords(q)) };
}

function rentContracts(q: string): QueryPlan["contracts"] {
  const renewed = /\brenew(?:ed|s|als?|ing)?\b/.test(q);
  const fresh = new RegExp(String.raw`\bnew(?:ly)?\s+(?:contracts?|agreements?|${RENT_WORD})\b`).test(q);
  return renewed === fresh ? undefined : renewed ? "renewed" : "new";
}

/** A year after the data ends can't be answered from past sales. */
function futureYearReason(q: string): string | null {
  const year = [...q.matchAll(/\b20\d{2}\b/g)].map((match) => Number(match[0])).find((value) => value > END_YEAR);
  return year ? `The data ends in ${monthLongLabel(DATA_END)}, so I can't answer about ${year}.` : null;
}

function findPlaces(q: string, patterns: { pattern: string; name: string }[]): { names: string[]; matches: { name: string; index: number; length: number }[]; masked: string } {
  const found = new Map<string, { index: number; length: number }>(); // area -> position in the question
  let text = ` ${q} `;
  // Longest names first, so "dubai creek harbour" wins over "creek harbour".
  for (const { pattern, name } of patterns) {
    const re = new RegExp(`(^|[^a-z0-9])(${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^a-z0-9]|$)`);
    const match = re.exec(text);
    if (!match) continue;
    const start = match.index + match[1]!.length;
    const after = text.slice(start + match[2]!.length);
    // Do not let a broad nickname consume a numbered place, while still
    // allowing questions such as "Damac Hills 3 bed".
    // A year ("Dubai Marina 2025") is not part of the place name either.
    // Neither is a price or a size ("JVC 1.3M", "JVC 850 sq ft").
    if (/^\s+(?!(?:19|20)\d{2}\b)\d{1,3}\b(?![.,]\d)(?!\s*(?:k|mn?|mil|millions?|thousand|aed|dhs?|dirhams?|sq|square)\b)(?!\s*[- ]?\s*(?:beds?|bedrooms?|br|b\/r|bhk|bd)\b)/.test(after)) continue;
    if (!found.has(name)) found.set(name, { index: start, length: match[2]!.length });
    // Blank out the match (same length) so shorter nicknames can't match it again.
    text = text.slice(0, start) + " ".repeat(match[2]!.length) + text.slice(start + match[2]!.length);
  }
  const matches = [...found.entries()].sort((a, b) => a[1].index - b[1].index).map(([name, position]) => ({ name, ...position }));
  return { names: matches.map(({ name }) => name), matches, masked: text };
}

const COMPARISON = /\b(compare|vs\.?|versus)\b/;

interface Located {
  buildings: string[];
  communities: string[];
  areas: string[];
  /** Every place in question order. */
  names: string[];
  /** The question with building names blanked out. Same length. */
  withoutBuildings: string;
  /** With every place name blanked out, and two extra spaces on each side. */
  masked: string;
  /** Set when a building name could mean more than one building. */
  problem: string | null;
  /** The question again, once for each building the name could mean. */
  choices: string[];
}

const blank = (text: string) => " ".repeat(text.length);

/**
 * Where a question means the community called The Villa, rather than a villa.
 * "Prices in the villa" and "the villa vs JVC" do. "The villa price in JVC" and "the villa market" don't.
 */
function findTheVilla(text: string, otherPlaces: number): number | null {
  if (!THE_VILLA) return null;
  for (const match of text.matchAll(/(?<![a-z0-9'’-])the villa(?![a-z0-9'’-])/g)) {
    const before = text.slice(0, match.index).trimEnd();
    const after = text.slice(match.index + match[0].length).trimStart();
    // "Compare the villa and the apartment in JVC" is about two homes.
    if (/^(?:and|or|vs\.?|versus|with|to|against) (?:the |an? )?(?:apartments?|flats?|town\s?houses?|studios?|villas?)\b/.test(after)) continue;
    // A thing said about one villa, a kind of home, or a numbered project such as The Villa 3.
    if (/^(?:(?:i|we|you|he|she|they|my|that|which|is|was|has|costs?|market|segment|sector|category|type)\b|(?:[a-z]+ ){0,3}(?:in|across|of|for) (?:all of )?dubai\b)/.test(after)) continue;
    if (/^\d{1,2}\b(?!\s*[- ]?\s*(?:beds?|bedrooms?|br|b\/r|bhk|bd)\b)/.test(after)) continue;
    const joins = /(?:^|\s)(?:and|vs\.?|versus|with|against|to)$/.test(before);
    const named = otherPlaces === 0
      // "The Villa villas" says the word twice, so the first is the name.
      ? before === "" || /^villas?\b/.test(after) || /(?:^|\s)(?:in|at|inside|within)$/.test(before)
      : COMPARISON.test(text) && (joins || /^(?:and|vs\.?|versus|with|against|to|,)(?:\s|$)/.test(after));
    if (named) return match.index;
  }
  return null;
}

/** Communities first, so a precise master-project filter wins over a broader DLD area alias. */
function findAreasAndCommunities(q: string) {
  const community = findPlaces(q, COMMUNITY_PATTERNS);
  const area = findPlaces(community.masked, AREA_PATTERNS);
  // Each search pads the text with a space, so positions are off by one, then two.
  const matches = [...community.matches.map((m) => ({ ...m, index: m.index - 1 })), ...area.matches.map((m) => ({ ...m, index: m.index - 2 }))];
  const communities = [...community.names];
  let { masked } = area;
  const villa = communities.includes("The Villa") ? null : findTheVilla(masked.slice(2, -2), matches.length);
  if (THE_VILLA && villa !== null) {
    const { length } = THE_VILLA;
    matches.push({ name: THE_VILLA, index: villa, length });
    communities.push(THE_VILLA);
    masked = masked.slice(0, villa + 2) + " ".repeat(length) + masked.slice(villa + 2 + length);
  }
  return { communities, areas: area.names, matches: matches.sort((a, b) => a.index - b.index), masked };
}

const isCommonWord = (word: string) => FILLER.has(word) || MONTHS.includes(word)
  || [ROOM_WORDS, TYPE_WORDS, REGISTRATION_WORDS, TREND_WORDS, COUNT_WORDS, YEAR_WORDS, RENT_TERMS, YIELD_TERMS, RENT_EXTRAS].some((pattern) => new RegExp(`^(?:${pattern.source})$`).test(word))
  || /^(?:beds?|bedrooms?|one|two|three|four|five|month|year|lofts?|penthouses?|land|villas?|houses?|luxury)$/.test(word);

/** One building from the matches, or a question back to the visitor. */
function chooseBuilding(options: Building[], areas: string[], words: string): { key: string } | { problem: string; names: string[] } {
  const inArea = options.filter((option) => areas.includes(option.area));
  const candidates = inArea.length > 0 ? inArea : options;
  if (candidates.length === 1) return { key: candidates[0]!.key };
  // "Creek Bay" covers "Creek Bay Tower A" and "Creek Bay Tower B".
  const shortest = [...candidates].sort((a, b) => a.norm.length - b.norm.length)[0]!;
  const whole = candidates.every((option) => option === shortest || (option.area === shortest.area && option.norm.startsWith(`${shortest.norm} `)));
  if (whole) return { key: shortest.key };
  const top = candidates.slice(0, 4);
  const sameName = candidates.every((option) => option.norm === shortest.norm);
  const names = top.map((option) => buildingLabel(option.key));
  const more = candidates.length > 4 ? ` and ${candidates.length - 4} more` : "";
  return { problem: `"${words}" matches more than one building: ${names.join(", ")}${more}. Ask again with the full name${sameName ? " and the area" : ""}.`, names: top.map((option) => (sameName ? `${option.name} in ${option.area}` : option.name)) };
}

let lastLocated: { q: string; result: Located } | null = null;

/** Finds every place a question names. `q` is lower case with single spaces. */
function locate(q: string): Located {
  if (lastLocated?.q === q) return lastLocated.result;
  const first = findAreasAndCommunities(q);
  const spans: Span[] = first.matches.map((match) => ({ start: match.index, end: match.index + match.length }));
  const found: { key: string; index: number }[] = [];
  let withoutBuildings = q;
  let problem: string | null = null;
  let choices: string[] = [];
  const take = (match: Span & { options: Building[] }) => {
    const words = q.slice(match.start, match.end);
    const chosen = chooseBuilding(match.options, first.areas, words);
    if ("problem" in chosen) {
      if (!problem) choices = chosen.names.map((name) => q.slice(0, match.start) + name + q.slice(match.end));
      problem ??= chosen.problem;
    } else if (!found.some((building) => building.key === chosen.key)) found.push({ key: chosen.key, index: match.start });
    withoutBuildings = withoutBuildings.slice(0, match.start) + blank(words) + withoutBuildings.slice(match.end);
  };
  for (const match of findExactBuildings(q, spans, first.areas, isCommonWord)) take(match);

  let rest = findAreasAndCommunities(withoutBuildings);
  if (!problem && (found.length === 0 || (found.length < MAX_SIDES && COMPARISON.test(q)))) {
    const unused = leftoverWords(rest.masked.slice(2, -2), found.length > 0);
    const hasPlace = rest.matches.length > 0;
    const match = unused.length > 0 ? findPartialBuilding(withoutBuildings, unused, hasPlace, isCommonWord) : null;
    // With an area named, a building somewhere else isn't what was meant.
    const options = match?.options.filter((option) => first.areas.length === 0 || found.length > 0 || first.areas.includes(option.area)) ?? [];
    if (match && options.length > 0) {
      take({ ...match, options });
      rest = findAreasAndCommunities(withoutBuildings);
    }
  }
  // In "Princess Tower in Dubai Marina" the area only says where the building is.
  const placesCount = found.length > 0 && (found.length > 1 || !COMPARISON.test(q)) ? 0 : rest.matches.length;
  const names = [...found.map(({ key, index }) => ({ name: key, index })), ...(placesCount ? rest.matches : [])].sort((a, b) => a.index - b.index).map(({ name }) => name);
  const result: Located = {
    buildings: found.sort((a, b) => a.index - b.index).map(({ key }) => key),
    communities: placesCount ? rest.communities : [],
    areas: placesCount ? rest.areas : [],
    names, withoutBuildings, masked: rest.masked, problem, choices,
  };
  lastLocated = { q, result };
  return result;
}

const tidyQuestion = (question: string) => question.toLowerCase().replace(/\s+/g, " ").trim();

/** True when a question names a building, or something that could be several buildings. */
export function namesBuilding(question: string): boolean {
  const { buildings, problem } = locate(tidyQuestion(question));
  return buildings.length > 0 || problem !== null;
}

/** Questions to offer when a building name was unclear. */
export const buildingChoices = (question: string): string[] => locate(tidyQuestion(question)).choices;

/** For a misspelled building: the words typed, and the question again with each of the nearest names. Null when nothing is close. */
export function similarBuildings(question: string): { typed: string; questions: string[] } | null {
  const text = question.replace(/\s+/g, " ").trim();
  const q = tidyQuestion(question);
  const { names, problem } = locate(q);
  if (problem || q.length !== text.length) return null;
  const unused = unusedWords(q);
  const match = unused.length > 0 ? findSimilarBuildings(q, unused, COMPARISON.test(q) ? [] : findAreasAndCommunities(q).areas, isCommonWord) : null;
  if (!match) return null;
  const typed = text.slice(match.start, match.end);
  // Beside a place it knows, that place's own figures may be what was wanted, so a short word isn't enough.
  if (names.length > 0 && typed.length < 7) return null;
  const questions = new Set<string>();
  for (const option of match.options.slice(0, 12)) {
    for (const name of [option.name, `${option.name} in ${friendlyPlace(option.area)}`]) {
      const next = text.slice(0, match.start) + name + text.slice(match.end);
      const read = locate(tidyQuestion(next));
      if (read.problem || !read.buildings.includes(option.key)) continue;
      questions.add(next);
      break;
    }
    if (questions.size === 3) break;
  }
  return questions.size > 0 ? { typed, questions: [...questions] } : null;
}

const maskPlaceNames = (q: string): string => locate(q).masked;

function mentionedPropertyTypes(q: string): QueryPlan["propertyType"][] {
  const found: QueryPlan["propertyType"][] = [];
  for (const match of q.matchAll(/\b(villas?|town\s?houses?|apartments?|flats?|units?|condos?)\b/g)) {
    const value = match[1]!;
    const type: QueryPlan["propertyType"] = /^villa/.test(value) ? "villa" : /^town/.test(value) ? "townhouse" : "apartment";
    if (!found.includes(type)) found.push(type);
  }
  return found;
}

function roomValue(value: string): QueryPlan["rooms"] {
  if (/^studios?$/.test(value)) return "studio";
  return toRooms(NUMBER_WORDS[value] ?? value);
}

function mentionedRooms(q: string): QueryPlan["rooms"][] {
  const matches: { value: QueryPlan["rooms"]; index: number }[] = [];
  for (const match of q.matchAll(/\bstudios?\b/g)) matches.push({ value: "studio", index: match.index });
  for (const match of q.matchAll(/\b(one|two|three|four|five|\d)\s*[- ]?\s*(?:\+\s*)?(?:beds?|bedrooms?|br|b\/r|bhk|bd)\b/g)) {
    matches.push({ value: roomValue(match[1]!), index: match.index });
  }
  // In "1 or 2 bed" and "2-3 bed", the bedroom suffix is shared. "1 to 3 bed" and "studio to 2 bed" include every count between.
  for (const match of q.matchAll(/\b(studios?|one|two|three|four|five|\d)\s*(and|or|to|through|&|\/|,|-|–)\s*(one|two|three|four|five|\d)\s*[- ]?\s*(?:\+\s*)?(?:beds?|bedrooms?|br|b\/r|bhk|bd)\b/g)) {
    const [first, last] = [/^studio/.test(match[1]!) ? 0 : Number(NUMBER_WORDS[match[1]!] ?? match[1]), Number(NUMBER_WORDS[match[3]!] ?? match[3])];
    const counts = /^(?:to|through|-|–)$/.test(match[2]!) && first < last ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : [first, last];
    counts.forEach((count, i) => matches.push({ value: count === 0 ? "studio" : toRooms(String(count)), index: match.index + i / 100 }));
  }
  matches.sort((a, b) => a.index - b.index);
  return matches.reduce<QueryPlan["rooms"][]>((values, match) => values.includes(match.value) ? values : [...values, match.value], []);
}

const NEGATION = String.raw`(?:not|non|no|without|except|excluding|exclude)`;
const NOT_OFF_PLAN = new RegExp(String.raw`\b${NEGATION}[\s-]+off[\s-]?plan\b`);
const NOT_READY = new RegExp(String.raw`\b${NEGATION}[\s-]+ready\b`);

function mentionedRegistrations(q: string): QueryPlan["registration"][] {
  // "not off-plan" means ready, and the other way round.
  if (NOT_OFF_PLAN.test(q)) return ["ready"];
  if (NOT_READY.test(q)) return ["off-plan"];
  const found: QueryPlan["registration"][] = [];
  if (/\boff[\s-]?plan\b/.test(q)) found.push("off-plan");
  if (/\b(ready|secondary|resale|completed(?! (?:sales?|deals?|transactions?)))\b/.test(q)) found.push("ready");
  return found;
}

export const MONEY = String.raw`(?:(?:aed|dhs?)\s*\d[\d,.]*(?:\s*(?:k|mn?|mil|millions?|thousand)\b)?|\d[\d,.]*\s*(?:k|mn?|mil|millions?|thousand|aed|dhs?|dirhams?)\b|\d{1,3}(?:,\d{3})+\b|\d{5,}\b)`;
const LIMIT_WORD = String.raw`(?:under|below|less than|cheaper than|up to|max(?:imum)?(?: of)?|within|over|above|more than|at least|min(?:imum)?(?: of)?|from|between|around|about)`;

const SIZE = String.raw`\d[\d,.]*\s*(?:sq\.?\s*(?:ft|feet|m|metres?|meters?)|sqft|sqm|square\s+(?:foot|feet|metres?|meters?))\b`;
/** Before a price, these make it a limit: a filter, not a price to check. */
const LIMIT_BEFORE = /(?:\b(?:under|below|(?:less|cheaper|more|higher|lower) than|up to|max(?:imum)?(?: of)?|within|over|above|at least|min(?:imum)?(?: of)?|from|between|budget(?: of| is)?)|\d\s*(?:and|to|-|–))\s*$/;
const AROUND_BEFORE = /\b(?:around|about|roughly|approximately)\s*$/;
/** Words that ask whether a price is right. */
const ASKING_WORDS = /\b(?:(?:over|under|well)[\s-]?priced|(?:too|very|a bit|quite) (?:much|high|low|expensive|cheap)|fair(?:ly)?|good|bad|great|reasonable|reasonably|realistic|okay|ok|expensive|cheap|high|low|ask(?:s|ed|ing)?|listed|listing|advertised|offer(?:s|ed|ing)?|quot(?:e|ed)|seller'?s?|owner'?s?|agent'?s?|check|bargain|fits?|sized?|big|large|buy|buying|wants?|wanted|size|area of|worth it|too)\b/g;
const BUDGET_WORDS = /\b(?:budget|what can i|can i (?:get|buy|find|afford)|afford|options)\b/;

interface AskingPrice { price: number; perSqft: boolean; sizeSqft: number | null; /** The question with the price, size and asking words blanked out. Same length. */ rest: string }

const toNumber = (text: string): number => {
  const value = Number(/\d[\d,.]*/.exec(text)![0].replace(/[.,]+$/, "").replace(/,/g, ""));
  return Math.round(value * (/\d\s*(?:mn?|mil|millions?)\b/.test(text) ? 1_000_000 : /\d\s*(?:k|thousand)\b/.test(text) ? 1000 : 1));
};

/** Before or after a price, these make it the most to pay. */
const UPPER_BEFORE = /\b(?:under|below|(?:less|cheaper|lower|smaller|(?:no|not) (?:more|over|bigger|larger|higher)) than|(?:no|not) over|up to|max(?:imum)?(?: of)?|within|budget(?: of| is)?)[\s:]*$/;
const UPPER_AFTER = /^\s*(?:or (?:less|under|below|cheaper)|max(?:imum)?|budget)\b/;
/** Before or after an amount, these make it the least. Checked first, because "not less than" also ends in "less than". */
const LOWER_BEFORE = /\b(?:over|above|(?:more|bigger|larger|greater|higher) than|(?:no|not) (?:less|smaller|lower|cheaper) than|(?:not|no) under|at least|min(?:imum)?(?: of)?|from|starting (?:from|at)|between)[\s:]*$/;
const LOWER_AFTER = /^\s*(?:\+|(?:plus|upwards|min(?:imum)?)\b|or (?:more|above|over|higher|bigger|larger)\b|and (?:above|over|up|more)\b)/;
const NOT_MORE = /\b(?:no|not) (?:(?:more|bigger|larger|higher) than|over)[\s:]*$/;
/** "Around 1M" covers this much on each side. */
const AROUND = 0.1;
const UNIT = { thousand: 1000, million: 1_000_000 };

/**
 * The limits in a text: one amount, a range, or a least and a most. Null when there are none,
 * or when an amount isn't one. `value` turns the matched text into a number.
 */
function limitsIn(text: string, amounts: RegExpExecArray[], value: (text: string) => number, plain: "around" | "most" | "none"): (Limits & { rest: string }) | null {
  if (amounts.length === 0 || amounts.length > 2) return null;
  let from: number | null = null;
  let to: number | null = null;
  let rest = text;
  for (const amount of amounts) {
    const before = text.slice(0, amount.index);
    const after = text.slice(amount.index + amount[0].length);
    const number = value(amount[0]);
    if (!(number > 0)) return null;
    const least = !NOT_MORE.test(before) && (LOWER_BEFORE.test(before) || LOWER_AFTER.test(after));
    const most = !least && (UPPER_BEFORE.test(before) || UPPER_AFTER.test(after));
    if (least) from = from === null ? number : NaN;
    else if (most || plain === "most") to = to === null ? number : NaN;
    else if (plain === "around" && amounts.length === 1) [from, to] = [Math.round(number * (1 - AROUND)), Math.round(number * (1 + AROUND))];
    else return null;
    // The words before it go too: "over", "or more".
    for (const pattern of [NOT_MORE, LOWER_BEFORE, UPPER_BEFORE, SPEND_BEFORE, AROUND_BEFORE]) {
      const word = pattern.exec(before);
      if (word) { rest = rest.slice(0, word.index) + blank(word[0]) + rest.slice(word.index + word[0].length); break; }
    }
    rest = rest.slice(0, amount.index) + blank(amount[0]) + rest.slice(amount.index + amount[0].length);
    const word = (LOWER_AFTER.exec(after) ?? UPPER_AFTER.exec(after))?.[0];
    if (word) rest = rest.slice(0, amount.index + amount[0].length) + blank(word) + after.slice(word.length);
  }
  if (Number.isNaN(from) || Number.isNaN(to) || (from !== null && to !== null && from >= to)) return null;
  return { from, to, rest };
}

const RANGE_JOIN = String.raw`\s*(?:and|to|-|–)\s*`;
const PRICE_RANGE = new RegExp(String.raw`(?:\b(?:between|from)\s+)?(?<![\d.,])(?:aed\s*|dhs?\s*)?(\d[\d,.]*)\s*(k|mn?|mil|millions?|thousand)?\s*(?:aed|dhs?|dirhams?)?${RANGE_JOIN}(${"MONEY"})`.replace("MONEY", MONEY));

/** "1M to 1.5M", "1 to 1.5 million" or "800 to 900k". Null when there's no range. */
function readRange(text: string): (Limits & { rest: string }) | null {
  const match = PRICE_RANGE.exec(text);
  if (!match || (!match[2] && /^(?:19|20)\d\d$/.test(match[1]!))) return null;
  const to = toNumber(match[3]!);
  const plain = Number(match[1]!.replace(/[.,]+$/, "").replace(/,/g, ""));
  // A first number with no unit takes the second one's, unless that puts it above the second.
  const from = match[2] ? toNumber(`${match[1]!.replace(/[.,]+$/, "")}${match[2]}`) : [plain >= 10_000 ? plain : 0, plain * UNIT.million, plain * UNIT.thousand].find((value) => value > 0 && value < to && value * 100 >= to);
  if (!from || !(from < to)) return null;
  return { from: Math.round(from), to, rest: text.replace(match[0], blank(match[0])) };
}

const SIZE_UNIT = String.raw`(?:sq\.?\s*(?:ft|feet|m|metres?|meters?)|sqft|sqm|square\s+(?:foot|feet|metres?|meters?))\b`;
const SIZE_RANGE = new RegExp(String.raw`(?:\b(?:between|from)\s+)?(\d[\d,.]*)\s*(?:${SIZE_UNIT})?${RANGE_JOIN}(\d[\d,.]*\s*${SIZE_UNIT})`);
/** Words that only phrase a size. */
const SIZE_FILLER = /\b(?:sized?|sizes|area of|big|bigger|large|larger|small|smaller|measuring|floor area|bua|built[\s-]?up)\b/g;
const toSqft = (text: string, unit = text): number => Math.round(Number(/\d[\d,.]*/.exec(text)![0].replace(/[.,]+$/, "").replace(/,/g, "")) * (/(?:\bsq\.?\s*m|sqm|met)/.test(unit) ? 10.7639 : 1));

/** The sizes a question asks for, in sq ft, or null. A size on its own covers homes close to it. */
function readSize(q: string): (Limits & { rest: string }) | null {
  const range = SIZE_RANGE.exec(q);
  if (range) {
    const [from, to] = [toSqft(range[1]!, range[2]), toSqft(range[2]!)];
    return from > 0 && from < to ? { from, to, rest: q.replace(range[0], blank(range[0])).replace(SIZE_FILLER, blank) } : null;
  }
  const found = limitsIn(q, [...q.matchAll(new RegExp(SIZE, "g"))], toSqft, "around");
  return found && { ...found, rest: found.rest.replace(SIZE_FILLER, blank) };
}

/** Yearly rents a question limits itself to, or null. */
function readRentLimit(q: string): (Limits & { rest: string }) | null {
  if (new RegExp(YIELD_TERMS.source).test(q) || PSF_WORDS.test(q) || /\b(?:how many|number of|since|trends?|over time|changed?)\b/.test(q)) return null;
  const named = mentionsRent(q) || /\blandlord/.test(q);
  if (named ? SALE_WORDS.test(q) : SALE_HINT.test(q) || !(PER_MONTH.test(q) || PER_YEAR.test(q))) return null;
  // The same amounts as a rent to check. One of those comes first.
  if (readRent(q)) return null;
  const amounts = [...q.matchAll(new RegExp(String.raw`${MONEY}|\b(?!(?:19|20)\d\d\b)\d{4}\b`, "g"))];
  const spending = SPEND_WORDS.test(q) || BUDGET_WORDS.test(q);
  const limits = readRange(q) ?? limitsIn(q, amounts, toNumber, spending ? "most" : "around");
  if (!limits) return null;
  const times = PER_MONTH.test(q) ? 12 : 1;
  return {
    from: limits.from && limits.from * times, to: limits.to && limits.to * times,
    rest: blankAllRentWords(limits.rest).replace(PER_MONTH, blank).replace(PER_YEAR, blank).replace(BUDGET_FILLER, blank).replace(RENT_FILLER, blank),
  };
}

/** Questions about what an amount can buy, where "for 1M" is a budget too. */
const SPEND_WORDS = /\b(?:where|budget|what can (?:i|we)|can (?:i|we) (?:get|find|afford)|afford|options)\b/;
const SPEND_BEFORE = /\b(?:for|with|in|around|about|have|spend)\s*$/;
/** Words that only phrase a budget question. "Best areas" gets the same list, which says how it's ranked. */
const BUDGET_FILLER = /\b(?:price range|range|over|above|more|upwards|least|starting|where should (?:i|we)|(?:best|top|good|right) (?:areas?|places?|communit(?:y|ies)|locations?|buildings|towers|projects|developments)|buildings|towers|projects|developments|(?:which|what) (?:building|tower|project|development)|buy|buying|purchas(?:e|ing)|afford(?:able)?|cheap|budgets?|options?|spend(?:ing)?|live|living|max(?:imum)?|under|below|within|up|less|least|locations?)\b/g;

/** With a budget, these ask for a list of buildings. "Tower" on its own could be part of a name. */
const BUILDING_LIST = /\b(?:buildings|towers|projects|developments|(?:which|what) (?:building|tower|project|development))\b/;

/** The prices someone wants to pay, or null. `q` has its place names blanked out. A size is left for readSize. */
function readBudget(q: string): (Limits & { /** The question with the prices, and any size, blanked out. Same length. */ rest: string }) | null {
  if (rentTopic(q) || mentionsRent(q) || PSF_WORDS.test(q)) return null;
  const text = readSize(q)?.rest ?? q;
  const prices = [...text.matchAll(new RegExp(MONEY, "g"))];
  // "What can I get for 1M" gives a most to pay. "Around 1M" asks for prices near it, unless it's a price to check.
  const spends = prices.length === 1 && SPEND_WORDS.test(text) && SPEND_BEFORE.test(text.slice(0, prices[0]!.index));
  const near = prices.length === 1 && !new RegExp(ASKING_WORDS.source).test(text) && AROUND_BEFORE.test(text.slice(0, prices[0]!.index));
  const limits = readRange(text) ?? limitsIn(text, prices, toNumber, spends ? "most" : near ? "around" : "none");
  return limits && { ...limits, rest: limits.rest.replace(BUDGET_FILLER, blank) };
}

/** The question without the amounts and sizes the reader has used. Same length. */
function withoutAmounts(q: string): string {
  const asked = readRent(q) ?? readRentLimit(q) ?? readBudget(q) ?? readAsking(q) ?? readSize(q);
  return asked?.rest ?? q;
}

/** True when code has to read a question, because the plan's prices, sizes and comparisons aren't Claude's to fill in. */
export function asksWithLimits(question: string): boolean {
  const q = maskPlaceNames(tidyQuestion(question));
  return readBudget(q) !== null || readRentLimit(q) !== null || readSize(q) !== null || mentionedRooms(q).length > 1;
}

/** True when a question limits the price. Code reads these, not Claude. */
export const asksWithinBudget = (question: string): boolean => readBudget(maskPlaceNames(tidyQuestion(question))) !== null;

const PER_MONTH = /\b(?:a|per|each|every)\s+month\b|\bmonthly\b|\/\s*(?:month|mo)\b/;
const PER_YEAR = /\b(?:a|per|each|every)\s+(?:year|annum)\b|\b(?:yearly|annual(?:ly)?)\b|\/\s*(?:year|yr)\b/;
const RENEWING = /\brenew(?:ed|s|als?|ing)?\b/;
/** With one of these, an amount without the word "rent" is a sale price. */
const SALE_HINT = /\b(?:pric\w*|sales?|sell\w*|sold|costs?|buy\w*|bought|purchas\w*|worth|off[\s-]?plan|ready|secondary|resale)\b/;
/** Words that only phrase a rent question, and how many cheques it's paid in. */
const RENT_FILLER = /\b(?:pay(?:s|ing)?|charg(?:es|ed|ing)|my|landlord'?s?|tenants?|sign(?:ing)?|moving|month|year|annum|yr|mo|(?:\d+|one|two|three|four|six|twelve)\s+che(?:que|ck)s?)\b/g;
/** Without the word "rent", an amount in this range is read as a yearly rent: homes don't sell for so little. */
const RENT_RANGE = [10_000, 200_000] as const;

interface RentAsked { amount: number; monthly: boolean; sizeSqft: number | null; /** True when the question never says it's a rent. */ assumed: boolean; /** The question with the rent, size and asking words blanked out. Same length. */ rest: string }

/** One rent to compare with past contracts, or null. `q` has its place names blanked out. */
function readRent(q: string): RentAsked | null {
  if (new RegExp(YIELD_TERMS.source).test(q) || PSF_WORDS.test(q) || COMPARISON.test(q) || /\b(?:how many|number of|since|trends?|over time|changed?)\b/.test(q)) return null;
  const named = mentionsRent(q) || /\blandlord/.test(q);
  if (named ? SALE_WORDS.test(q) : SALE_HINT.test(q)) return null;
  const { text, sizeSqft } = takeSize(q) ?? {};
  if (text === undefined) return null;
  // "7000 a month" has no comma, and could look like a year if it began with 20.
  const amounts = [...text.matchAll(new RegExp(String.raw`${MONEY}|\b(?!(?:19|20)\d\d\b)\d{4}\b`, "g"))];
  if (amounts.length !== 1) return null;
  const [found] = amounts as [RegExpExecArray];
  const before = text.slice(0, found.index);
  const after = text.slice(found.index + found[0].length);
  const asks = new RegExp(ASKING_WORDS.source).test(text);
  if (LIMIT_BEFORE.test(before) || UPPER_AFTER.test(after) || LOWER_AFTER.test(after) || (!asks && (AROUND_BEFORE.test(before) || BUDGET_WORDS.test(text) || SPEND_WORDS.test(text)))) return null;
  const amount = toNumber(found[0]);
  const monthly = PER_MONTH.test(text);
  if (!(amount > 0)) return null;
  if (!named) {
    const yearly = monthly ? amount * 12 : amount;
    if (yearly < RENT_RANGE[0] || yearly >= RENT_RANGE[1] || !(asks || monthly || PER_YEAR.test(text) || RENEWING.test(text))) return null;
  }
  return {
    amount, monthly, sizeSqft: sizeSqft ?? null, assumed: !named && !monthly && !PER_YEAR.test(text) && !RENEWING.test(text),
    rest: blankAllRentWords(before.replace(AROUND_BEFORE, blank) + blank(found[0]) + after).replace(ASKING_WORDS, blank).replace(RENT_FILLER, blank),
  };
}

/** What a rent check still needs before it means anything. */
function rentProblem({ amount, monthly }: RentAsked, q: string, places: number): string | null {
  if (places === 0) return "Tell me which area or building the home is in, for example \"Is AED 85K a fair rent for a 1-bed apartment in JVC?\"";
  if (places > 1) return "I can check a rent in one place at a time. Name the area or building the home is in.";
  if (!monthly && amount < RENT_RANGE[0]) return "That's too low for a yearly rent. If it's a monthly rent, add \"a month\".";
  if (mentionedRooms(q).length === 0) return "Add the bedrooms, so I can compare the rent with similar homes. For example, \"Is AED 85K a fair rent for a 1-bed apartment in JVC?\"";
  return null;
}

/** The size in a question, and the question without it. Null when there are several sizes, or one is a limit. */
function takeSize(q: string): { text: string; sizeSqft: number | null } | null {
  const sizes = [...q.matchAll(new RegExp(`(?:\\b(?:around|about)\\s+)?${SIZE}`, "g"))];
  if (sizes.length > 1 || sizes.some((size) => LIMIT_BEFORE.test(q.slice(0, size.index)))) return null;
  const size = sizes[0]?.[0];
  if (!size) return { text: q, sizeSqft: null };
  const value = Number(/\d[\d,.]*/.exec(size)![0].replace(/[.,]+$/, "").replace(/,/g, "")) * (/(?:\bsq\.?\s*m|sqm|met)/.test(size) ? 10.7639 : 1);
  return { text: q.replace(size, blank(size)), sizeSqft: Math.round(value) || null };
}

/** One price to compare with past sales, or null. `q` has its place names blanked out. */
function readAsking(q: string): AskingPrice | null {
  if (readBudget(q) || rentTopic(q) || mentionsRent(q) || COMPARISON.test(q) || /\b(?:how many|number of|since|trend|over time)\b/.test(q)) return null;
  const { text, sizeSqft = null } = takeSize(q) ?? {};
  if (text === undefined) return null;
  const prices = [...text.matchAll(new RegExp(String.raw`${MONEY}|\b\d[\d,]*(?=\s*(?:aed\s*|dhs?\s*)?(?:per\s*sq|psf|\/\s*sq))|(?<=\bper sq ft )\d[\d,]*`, "g"))];
  if (prices.length !== 1) return null;
  const [price] = prices as [RegExpExecArray];
  const before = text.slice(0, price.index);
  const asks = new RegExp(ASKING_WORDS.source).test(text);
  if (LIMIT_BEFORE.test(before) || LOWER_AFTER.test(text.slice(price.index + price[0].length)) || (!asks && (AROUND_BEFORE.test(before) || BUDGET_WORDS.test(text)))) return null;
  const amount = toNumber(price[0]);
  if (!(amount > 0)) return null;
  return {
    price: amount, perSqft: PSF_WORDS.test(text) && amount < LOWEST_PRICE, sizeSqft,
    rest: (text.slice(0, price.index).replace(AROUND_BEFORE, blank) + blank(price[0]) + text.slice(price.index + price[0].length)).replace(ASKING_WORDS, blank),
  };
}
/** Below this, a number is a rent or a price per sq ft, not the price of a home. */
const LOWEST_PRICE = 50_000;

/** True when a question gives a price to compare with past sales. Code reads these, not Claude. */
export const asksAboutPrice = (question: string): boolean => readAsking(maskPlaceNames(tidyQuestion(question))) !== null;

/** What a price check still needs before it means anything. */
function askingProblem(asking: AskingPrice, q: string, places: number): string | null {
  if (places === 0) return "Tell me which area or building the home is in, for example \"Is AED 1.2M fair for a 1-bed apartment in JVC?\"";
  if (places > 1) return "I can check a price in one place at a time. Name the area or building the home is in.";
  if (!asking.perSqft && asking.price < LOWEST_PRICE) return "That's too low for the price of a home. If it's a price per sq ft, add \"per sq ft\".";
  if (!asking.perSqft && !asking.sizeSqft && mentionedRooms(q).length === 0) return "Add the bedrooms or the size, so I can compare the price with similar homes. For example, \"Is AED 1.2M fair for a 1-bed apartment in JVC?\"";
  return null;
}

/** How the answer to a question about penthouses starts. */
export const PENTHOUSE_REASON = "The official records rarely label a home ";

/** How the answer to a question about offices, shops or land starts. */
export const HOMES_ONLY_REASON = "This data only covers homes, so I can't answer about ";
/** Where the site shows what was asked for. Null for land and warehouses, which it doesn't show. */
export const commercialPageFor = (reason: string): "offices" | "shops" | "both" | null => {
  const asked = reason.slice(HOMES_ONLY_REASON.length);
  return /office/.test(asked) ? "offices" : /shop|retail/.test(asked) ? "shops" : /commercial/.test(asked) ? "both" : null;
};

/** Things a question can ask for that the query plan has no field for. Checked in order. */
const UNSUPPORTED_FILTERS: [RegExp, (phrase: string) => string][] = [
  [new RegExp(String.raw`\b(?:${LIMIT_WORD}\s+)?\d[\d,.]*\s*(?:sq\.?\s*(?:ft|feet|m|metres?|meters?)|sqft|sqm|square\s+(?:foot|feet|metres?|meters?))\b`),
    (phrase) => `I can use one size or one range of sizes, such as "over 1,000 sq ft", so I can't use "${phrase}".`],
  [new RegExp(String.raw`\b(?:${LIMIT_WORD}\s+)?(?:\d[\d,.]*\s*(?:and|to|-|–)\s*)?${MONEY}`),
    (phrase) => `I can only filter by the price of the whole home, such as "under AED 1.5M" or "AED 1M to AED 2M", so I can't use "${phrase}".`],
  [/\b(?:(?:most|least) expensive|most popular|cheapest|priciest|highest|lowest|biggest|largest|smallest|busiest|maximum|minimum|best|top(?:\s+\d+)?)\b/,
    (phrase) => `I can only rank areas by their number of sales, so I can't use "${phrase}". Leave it out to see the median and the usual range.`],
  [/\b(?:offices?|shops?|retail|warehouses?|commercial|land|plots?)\b/,
    (phrase) => `${HOMES_ONLY_REASON}"${phrase}".`],
  // A label from adverts. In the records, about 30 sales a year have it in all of Dubai.
  [/\bpenthouses?\b/, () => `${PENTHOUSE_REASON}"penthouse", so I can't show them separately. Many are listed as ordinary large apartments.`],
  [/\b(?:duplex(?:es)?|triplex(?:es)?|lofts?|mansions?|bungalows?|(?:hotel|serviced)\s+(?:apartments?|flats?|units?))\b/,
    (phrase) => `I can only tell apartments and villas apart, so I can't use "${phrase}". Ask about apartments or villas instead.`],
];

function unsupportedFilterReason(maskedQuestion: string): string | null {
  for (const [pattern, reason] of UNSUPPORTED_FILTERS) {
    const match = pattern.exec(maskedQuestion);
    if (match) return reason(match[0].trim());
  }
  return null;
}

/** Detect filter intent that a query plan cannot represent without dropping it. */
export function filterIntentUnsupportedReason(question: string, plan?: QueryPlan): string | null {
  const q = maskPlaceNames(question.toLowerCase().replace(/\s+/g, " ").trim());
  const types = mentionedPropertyTypes(q);
  const rooms = mentionedRooms(q);
  const amount = new RegExp(MONEY).exec(q);
  const rent = readRent(q);
  const rentLimit = readRentLimit(q);
  const budget = readBudget(q);
  if (budget && (budget.to ?? budget.from)! < LOWEST_PRICE) return "That's too low for the price of a home. If it's a yearly rent, ask about the rent in a place instead.";
  if (rentLimit && (rentLimit.to ?? rentLimit.from)! < RENT_RANGE[0]) return "That's too low for a yearly rent. If it's a monthly rent, add \"a month\".";
  if (rentTopic(q) && amount && !rent && !rentLimit) return `I can only use a yearly or monthly rent for the whole home, such as "under AED 100K", so I can't use "${new RegExp(`\\b(?:${LIMIT_WORD}\\s+)?${MONEY}`).exec(q)?.[0] ?? amount[0]}".`;
  const filterReason = unsupportedFilterReason(withoutAmounts(q));
  if (filterReason) return filterReason;
  if (types.length > 1) return propertyTypeMessage(types);
  if (rooms.length > 1) {
    const places = locate(tidyQuestion(question)).names.length;
    // A price check needs one kind of home, and a list of areas compares areas already.
    if (places === 0 || rent || readAsking(q)) return bedroomMessage(rooms);
    if (places * rooms.length > MAX_SIDES) return `I can compare up to ${MAX_SIDES} things at a time, such as 2 places with 2 bedroom counts. Leave out a place or a bedroom count.`;
  }
  if (plan?.status === "ok" && types.length === 1 && plan.propertyType !== types[0]) return propertyTypeMessage(types);
  if (plan?.status === "ok" && rooms.length === 1 && plan.rooms !== rooms[0]) return bedroomMessage(rooms);
  return null;
}

const joinAsked = (values: string[]) => values.length === 1 ? values[0]! : `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`;
const propertyTypeMessage = (types: QueryPlan["propertyType"][]) =>
  `I can answer one property type at a time. Ask about ${joinAsked(types.map((type) => type === "townhouse" ? "townhouses" : `${type}s`))} separately, or leave the type out to include both.`;
const bedroomMessage = (rooms: QueryPlan["rooms"][]) =>
  `I can answer one bedroom count at a time. Ask about ${joinAsked(rooms.map((room) => room === "studio" ? "studios" : `${room}-beds`))} separately, or leave the bedrooms out to include all.`;

function friendlyPlace(name: string): string {
  if (name.includes("|")) return buildingLabel(name);
  const area = AREAS.find((candidate) => candidate.name === name);
  return area ? displayName(area.name, area.aliases.length ? area.aliases : EVERYDAY_NAMES[area.name] ?? []) : name;
}

/** Reject comparison shapes the current query plan cannot represent without dropping intent. */
export function comparisonUnsupportedReason(question: string): string | null {
  const q = question.toLowerCase().replace(/\s+/g, " ").trim();
  const places = locate(q).names;
  if (places.length > MAX_SIDES) {
    const suggestion = [places[0]!, places.at(-1)!].map(friendlyPlace);
    return `I can compare up to ${MAX_SIDES} places at a time. Try 'Compare ${suggestion.join(" and ")}'.`;
  }
  if (COMPARISON.test(q)) {
    const types = mentionedPropertyTypes(maskPlaceNames(q));
    if (types.length > 1) return propertyTypeMessage(types);
  }
  return null;
}

/** Words that only phrase a question. Leaving them out doesn't change the answer. */
const FILLER = new Set(`
  a an the of in at for on to from by with over during and or is are was were be been do does did has have had can could would will
  it its that these those there their i i'd i'm me my we us you your what what's whats which when where how how's much many
  show tell give find get see list know want need like please check look looking
  compare compared comparison vs versus between than against cheaper expensive higher lower
  price prices priced pricing cost costs value values worth rate rates paid pay bought
  sell sells selling sold sale sales go goes went going deal deals transaction transactions registered recorded happened
  home homes property properties residential place places area areas community communities district overall total all any every anywhere
  median average avg mean typical typically usual usually normal actual actually real
  data record records figure figures number numbers stats statistics evidence market history past
  am i've we've ones one people folks someone anyone similar same guide ballpark rough roughly idea estimate thinking getting get considering interested
  pricey pricier dear dearer costly need needed money cash difference more less as if so there here then too also about around within
  day days week moment damage set back fetch fetching fetched charge sort kind kinds type types please thanks thank hey hi whereabouts let's lets
  having comps comparables comparable averaging closed thoughts they them torn only bro rn atm pls plz wife husband colleague friend share got quote quoted reached was were
  changed hands moved units buyers buyer owners sellers live living range ranges generally exactly nowadays
  latest current currently now today right recent recently lately dubai uae aed dirham dirhams so far just only also
`.trim().split(/\s+/));

const ROOM_WORDS = /\b(?:(?:one|two|three|four|five|\d)\s*(?:and|or|to|through|&|\/|,|-|–)\s*)?(?:one|two|three|four|five|\d)\s*[- ]?\s*(?:\+\s*)?(?:beds?|bedrooms?|br|b\/r|bhk|bd)\b|\bstudios?\b/g;
const BUILDING_WORDS = /\b(?:towers?|buildings?|projects?|developments?)\b/;
const TYPE_WORDS = /\b(?:villas?|town\s?houses?|apartments?|flats?|units?|condos?)\b/g;
const REGISTRATION_WORDS = /\b(?:(?:not|non|no|without|except|excluding|exclude)[\s-]+)?(?:off[\s-]?plan|ready|secondary|resale|completed)\b/g;

/**
 * The parts of a question this reader didn't use, in the visitor's own words.
 * It removes everything that went into the plan, then the filler words.
 * Whatever is left might matter, so it is never dropped silently.
 */
export function unusedPhrases(question: string): string[] {
  const original = question.replace(/\s+/g, " ").trim();
  const q = original.toLowerCase();
  const { masked, buildings } = locate(q);
  // Lower-casing can change the length of a few non-English letters.
  const source = q.length === original.length ? original : q;
  // Each of the two place searches pads the text with a space on both sides.
  const phrases: Span[] = [];
  for (const word of leftoverWords(masked.slice(2, -2), buildings.length > 0)) {
    const previous = phrases.at(-1);
    if (previous && source.slice(previous.end, word.start) === " ") previous.end = word.end;
    else phrases.push({ ...word });
  }
  return phrases.map(({ start, end }) => source.slice(start, end));
}

/** Well-known places the figures only cover as part of a bigger area: [names, how to say it, the area]. */
const PARTS: [RegExp, string, string][] = [
  // The sample data has no communities, so these are part of a bigger area there.
  [/\b(?:jbr|jumeirah beach residences?)\b/, "JBR", "Dubai Marina"],
  [/\bbluewaters(?: island)?\b/, "Bluewaters", "Dubai Marina"],
  [/\bdubai harbou?r\b/, "Dubai Harbour", "Dubai Marina"],
  [/\bemaar beachfront\b/, "Emaar Beachfront", "Dubai Marina"],
  // Nearly every Emirates Living sale is in The Springs, and none are recorded under The Meadows.
  [/\b(?:the )?springs\b/, "The Springs", "Emirates Living"],
  [/\b(?:the )?meadows\b/, "The Meadows", "Emirates Living"],
];

/** Names people use for a district that the official records split into several places. */
const SPLIT: [RegExp, string[]][] = [
  [/\b(?:meydan|maydan)(?: city)?\b/, ["Meydan One", "Nad Al Sheba 1", "District One"]],
  [/\b(?:mbr city|mohammed bin rashid (?:al maktoum )?city)\b/, ["District One", "Sobha Hartland", "Meydan One"]],
  [/\bal barsha\b/, ["Al Barsha First", "Al Barsha Second", "Al Barsha Third"]],
  [/\bal s[ua]f(?:ou|u)h\b/, ["Al Safouh First", "Al Safouh Second"]],
  [/\b(?:dip|dubai investments? park)\b/, ["Dubai Investment Park First", "Dubai Investment Park Second"]],
  [/\bjumeirah?\b/, ["Jumeirah First", "Jumeirah Second", "Jumeirah Third"]],
  [/\bumm? suq(?:ei|ai)m\b/, ["Um Suqaim First", "Um Suqaim Second", "Um Suqaim Third"]],
  [/\bal (?:quoz|goze)\b/, ["Al Goze First", "Al Goze Third", "Al Goze Fourth"]],
  [/\bdeira\b/, ["Al Murqabat", "Al Rega", "Naif"]],
  [/\bbur dubai\b/, ["Al Karama", "Mankhool", "Al Raffa"]],
];

/**
 * Set when a question's only place is inside a bigger one, or is split into several,
 * with the question put another way. Building names are left to the building search.
 */
export function partOfArea(question: string): { reason: string; questions: string[]; split: boolean } | null {
  const q = tidyQuestion(question);
  if (findAreasAndCommunities(q).matches.length > 0) return null;
  const known = (place: string) => findAreasAndCommunities(place.toLowerCase()).matches.length > 0;
  /** The words matched, unless they belong to a longer name such as "Bluewaters Bay". */
  const named = (pattern: RegExp): string | null => {
    const match = pattern.exec(q);
    if (!match) return null;
    const end = match.index + match[0].length;
    const inName = findExactBuildings(q, [], [], isCommonWord).some((span) => span.end - span.start > match[0].length && span.start <= match.index && span.end >= end);
    return inName || leftoverWords(q.replace(match[0], blank(match[0])), false).length > 0 ? null : match[0];
  };
  for (const [pattern, label, area] of PARTS) {
    const words = named(pattern);
    if (words && known(area)) return { reason: `I can't show ${label} on its own yet. It's part of ${area}, which I can answer about.`, questions: [q.replace(words, area)], split: false };
  }
  for (const [pattern, places] of SPLIT) {
    const words = named(pattern);
    const choices = words ? places.filter(known) : [];
    if (words && choices.length > 0) return { reason: `The official records split "${words}" into smaller areas.`, questions: choices.map((place) => q.replace(words, place)), split: true };
  }
  return null;
}

/** Where a question names places and buildings. */
export function placeSpans(question: string): Span[] {
  const q = question.toLowerCase();
  const masked = locate(q).masked.slice(2, -2);
  const spans: Span[] = [];
  for (let i = 0; i < q.length; i++) {
    if (q[i] === " " || masked[i] !== " ") continue;
    const previous = spans.at(-1);
    if (previous && q.slice(previous.end, i).trim() === "") previous.end = i + 1;
    else spans.push({ start: i, end: i + 1 });
  }
  return spans;
}

const onlyLimits = (found: Limits | null): Limits | null => found && { from: found.from, to: found.to };

/** Details stated outright in a question, even when the rest of it wasn't understood. */
export function explicitDetails(question: string): { rooms: QueryPlan["rooms"]; propertyType: QueryPlan["propertyType"]; dates: DateRange | null; rent: RentAsked | null; asking: AskingPrice | null; budget: number | null; priceFrom: number | null; rentLimit: Limits | null; size: Limits | null; severalRooms: boolean } {
  const { masked } = locate(tidyQuestion(question));
  return { rent: readRent(masked), asking: readAsking(masked), budget: readBudget(masked)?.to ?? null, priceFrom: readBudget(masked)?.from ?? null, rentLimit: onlyLimits(readRentLimit(masked)), size: readRent(masked) || readAsking(masked) ? null : onlyLimits(readSize(masked)), severalRooms: mentionedRooms(masked).length > 1, rooms: findRooms(masked), propertyType: findType(masked), dates: matchDates(masked)?.range ?? null };
}

/** Single words the reader has no use for. `q` is lower case with single spaces. */
export function unusedWords(q: string): Span[] {
  const { masked, buildings } = locate(q);
  return leftoverWords(masked.slice(2, -2), buildings.length > 0);
}

/** Answerable questions about the same home, for when the one asked can't be answered. */
export function relatedQuestions(question: string): string[] {
  const { names, areas, masked, problem } = locate(tidyQuestion(question));
  const [name] = names;
  if (problem || names.length !== 1 || !name) return [];
  const [rooms, types] = [mentionedRooms(masked), mentionedPropertyTypes(masked)];
  const room = rooms.length === 1 ? rooms[0]! : null;
  const kind = room === "studio" ? "apartments" : types.length === 1 ? `${types[0]}s` : "homes";
  const homes = `${room === "studio" ? "studio " : room ? `${room}-bed ` : ""}${kind}`;
  const place = name.includes("|") ? buildingName(name) : friendlyPlace(name);
  const rent = `Rent for ${homes} in ${place}`;
  if (areas.some(isRentOnlyArea)) return [rent];
  return [`What did ${homes} in ${place} sell for?`, rent, `Rental yield for ${homes} in ${place}`];
}

/**
 * Searches that find large apartments, for a question about penthouses. Some may have
 * no sales, so the caller tries them first. Never says that a large home is a penthouse.
 */
export function largeHomeQuestions(question: string): string[] {
  const q = tidyQuestion(question);
  const { names, areas, masked, problem } = locate(q);
  if (problem) return [];
  const rent = rentTopic(masked) || areas.some(isRentOnlyArea);
  const start = rent ? "Rent for " : "";
  const places = names.map((name) => (name.includes("|") ? buildingName(name) : friendlyPlace(name)));
  // This free demo answers one place at a time, so a question about all of Dubai gets examples.
  if (places.length !== 1) return (places.length ? places : ["Palm Jumeirah", "Dubai Marina", "Downtown Dubai"]).slice(0, 3).map((place) => `${start}4-bed apartments in ${place}`);
  const [place] = places;
  const asked = mentionedRooms(masked).filter((room) => room !== "studio");
  const rooms = (asked.length === 1 ? asked : ["4", "5"]).map((room) => `${start}${/^5/.test(room) ? "5+ bed" : `${room}-bed`} apartments in ${place}`);
  // A price someone asked about is kept, for the home most like a penthouse.
  const asking = readAsking(masked);
  if (asking && !asking.perSqft && !rent) rooms.unshift(`Is AED ${asking.price.toLocaleString("en-US")} fair for a ${rooms[0]!.replace("apartments", "apartment")}?`);
  // Rents have no sizes.
  return rent ? rooms : [...rooms, `Apartments over 3,000 sq ft in ${place}`];
}

/** Words left after removing everything that goes into a plan, then the filler. */
function leftoverWords(text: string, hasBuilding: boolean): Span[] {
  let left = blankRentWords(withoutAmounts(text));
  const dates = matchDates(left)?.text;
  if (dates) left = left.replace(dates, blank(dates));
  for (const used of [ROOM_WORDS, TYPE_WORDS, REGISTRATION_WORDS, PSF_WORDS, COUNT_WORDS, YEAR_WORDS, TREND_WORDS, ...(hasBuilding ? [BUILDING_WORDS] : [])]) {
    left = left.replace(new RegExp(used.source, "g"), blank);
  }
  return [...left.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu)]
    .filter((match) => !FILLER.has(match[0].replace(/’/g, "'")))
    .map((match) => ({ start: match.index, end: match.index + match[0].length }));
}

function unknownWordsReason(unused: string[]): string {
  // Another alphabet, such as Cyrillic. Arabic questions reach this file already read (see arabic/read.ts).
  if (unused.some((phrase) => /[^\p{Script=Latin}\p{Script=Arabic}\p{N}\p{M}\s'’-]/u.test(phrase))) {
    return "I can only read questions in English or Arabic, for example \"1-bed apartments in JVC\".";
  }
  const longest = unused.reduce((best, phrase) => (phrase.length > best.length ? phrase : best));
  const suggestions = placeSuggestions();
  return `I don't recognise '${longest}' yet.${suggestions.length ? ` Try one of: ${suggestions.join(", ")}.` : ""}`;
}

function placeSuggestions(): string[] {
  const preferred = ["JVC", "Dubai Marina", "Business Bay", "JLT", "Al Furjan"];
  const available = new Set([
    ...AREAS.flatMap((area) => [area.name.toLowerCase(), ...area.aliases]),
    ...COMMUNITIES.flatMap((community) => [community.name.toLowerCase(), ...community.aliases]),
  ]);
  return preferred.filter((name) => available.has(name.toLowerCase())).slice(0, 5);
}

function findRooms(q: string): QueryPlan["rooms"] {
  return mentionedRooms(q)[0] ?? "any";
}

const toRooms = (n: string): QueryPlan["rooms"] => (Number(n) >= 5 ? "5+" : (n as QueryPlan["rooms"]));

function findType(q: string): QueryPlan["propertyType"] {
  return mentionedPropertyTypes(q)[0] ?? "any";
}

function findRegistration(q: string): QueryPlan["registration"] {
  const registrations = mentionedRegistrations(q);
  return registrations.length === 1 ? registrations[0]! : "any";
}

type DateRange = { dateFrom: string; dateTo: string };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const END_YEAR = Number(DATA_END.slice(0, 4));
const lastMonths = (n: number): DateRange => ({ dateFrom: addMonths(DATA_END, -(n - 1)), dateTo: DATA_END });

const MONTH_NAME = `(${MONTHS.join("|")})`;
const monthOf = (year: number, name: string) => `${year}-${String(MONTHS.indexOf(name) + 1).padStart(2, "0")}`;
/** Part of a year: part 2 of 4 is April to June, part 1 of 2 is January to June. */
const yearPart = (year: string, part: number, parts: 2 | 4): DateRange => {
  const months = 12 / parts;
  const dateFrom = addMonths(`${year}-01`, (part - 1) * months);
  return { dateFrom, dateTo: addMonths(dateFrom, months - 1) };
};
const ORDINALS = ["first", "second", "third", "fourth"];
const COUNT_WORD_VALUES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** Checked in order. The first match sets the period. */
const DATE_RULES: [RegExp, (match: RegExpExecArray) => DateRange][] = [
  // "between March and June 2025", "November 2025 to February 2026"
  [new RegExp(`\\b(?:(?:between|from)\\s+)?${MONTH_NAME}(?:\\s+(20\\d{2}))?\\s*(?:-|–|to|until|through|and)\\s*${MONTH_NAME}\\s+(20\\d{2})\\b`), (m) => {
    const dateTo = monthOf(Number(m[4]), m[3]!);
    const sameYear = monthOf(Number(m[2] ?? m[4]), m[1]!);
    // "November to February 2026" starts the year before.
    return { dateFrom: !m[2] && sameYear > dateTo ? addMonths(sameYear, -12) : sameYear, dateTo };
  }],
  [/\bq([1-4])\s*(?:of\s+)?(20\d{2})\b/, (m) => yearPart(m[2]!, Number(m[1]), 4)],
  [/\b(first|second|third|fourth)\s+quarter\s+(?:of\s+)?(20\d{2})\b/, (m) => yearPart(m[2]!, ORDINALS.indexOf(m[1]!) + 1, 4)],
  [/\bh([12])\s*(?:of\s+)?(20\d{2})\b/, (m) => yearPart(m[2]!, Number(m[1]), 2)],
  [/\b(first|second)\s+half\s+(?:of\s+)?(20\d{2})\b/, (m) => yearPart(m[2]!, ORDINALS.indexOf(m[1]!) + 1, 2)],
  [/\b(?:last|past|previous)\s+(\d{1,2})\s+months?\b/, (m) => lastMonths(Number(m[1]))],
  [new RegExp(`\\b(?:last|past|previous)\\s+(${COUNT_WORD_VALUES.join("|")})\\s+months?\\b`), (m) => lastMonths(COUNT_WORD_VALUES.indexOf(m[1]!) + 1)],
  [/\bpast year\b/, () => lastMonths(12)],
  // "last 5 years" compares now with five years ago: 2021 to 2026.
  [new RegExp(`\\b(?:last|past|previous)\\s+(\\d{1,2}|${COUNT_WORD_VALUES.join("|")})\\s+years?\\b`), (m) => {
    const years = Number(m[1]) || COUNT_WORD_VALUES.indexOf(m[1]!) + 1;
    return years <= 1 ? lastMonths(12) : { dateFrom: `${END_YEAR - years}-01`, dateTo: DATA_END };
  }],
  [/\b(?:last|past|previous)\s+month\b/, () => lastMonths(1)],
  [/\b(?:last|past|previous)\s+quarter\b/, () => lastMonths(3)],
  [/\b(?:last|past|previous)\s+half year\b/, () => lastMonths(6)],
  [/\bthis year\b|\bytd\b|\byear to date\b/, () => ({ dateFrom: `${END_YEAR}-01`, dateTo: DATA_END })],
  [/\blast year\b/, () => ({ dateFrom: `${END_YEAR - 1}-01`, dateTo: `${END_YEAR - 1}-12` })],
  [/\bsince\s+(20\d{2})\b/, (m) => ({ dateFrom: `${m[1]}-01`, dateTo: DATA_END })],
  [/\b(20\d{2})\s*(?:-|to|until|and)\s*(20\d{2})\b/, (m) => ({ dateFrom: `${m[1]}-01`, dateTo: `${m[2]}-12` })],
  [new RegExp(`\\bsince\\s+(${MONTHS.join("|")})\\s+(20\\d{2})\\b`), (m) => ({ dateFrom: `${m[2]}-${String(MONTHS.indexOf(m[1]!) + 1).padStart(2, "0")}`, dateTo: DATA_END })],
  [new RegExp(`\\b(${MONTHS.join("|")})\\s+(20\\d{2})\\b`), (m) => {
    const month = `${m[2]}-${String(MONTHS.indexOf(m[1]!) + 1).padStart(2, "0")}`;
    return { dateFrom: month, dateTo: month };
  }],
  [/\b(20\d{2})\b/, (m) => ({ dateFrom: `${m[1]}-01`, dateTo: `${m[1]}-12` })],
  [/\b(?:lately|recently|recent)\b/, () => lastMonths(6)],
];

function matchDates(q: string): { range: DateRange; text: string } | null {
  for (const [pattern, range] of DATE_RULES) {
    const match = pattern.exec(q);
    if (match) return { range: range(match), text: match[0] };
  }
  return null;
}

const findDates = (q: string): DateRange => matchDates(q)?.range
  ?? (YEAR_WORDS.test(q) && DATA_INFO.historyFrom ? { dateFrom: `${DATA_INFO.historyFrom}-01`, dateTo: DATA_END } : defaultDateRange());

const PSF_WORDS = /\b(?:per\s*(?:sq\.?\s*ft|square\s*f(?:oo|ee)t|sqft|foot)|psf|per sq)\b|\/\s*(?:sq\.?\s*ft|sqft)\b/;
const COUNT_WORDS = /\b(?:how many|number of|count|volume|transactions? count|sales (?:per|each|by) month|monthly sales(?! prices?))\b/;
const YEAR_WORDS = /\b(?:year by year|year on year|yearly|annual(?:ly)?|by year|(?:each|per|every) year|over the years|long[\s-]?term|historical(?:ly)?|price history)\b/;
export const MONTH_WORDS = /\b(?:month by month|monthly|each month|per month|by month)\b/;
const TREND_WORDS = /\b(?:trends?|month by month|monthly|over time|each month|per month|by month|changes?|changed|going (?:up|down)|rising|falling|risen|fallen|chart)\b/;

function findMetric(q: string): QueryPlan["metric"] {
  if (PSF_WORDS.test(q)) return "median_price_per_sqft";
  if (COUNT_WORDS.test(q)) return "count";
  return "median_price";
}

function findGroupBy(q: string, areas: string[]): QueryPlan["groupBy"] {
  if (YEAR_WORDS.test(q)) return "year";
  // Keep the requested trend plan even for one-month datasets; validatePlan
  // adds the coverage warning so the user's intent remains visible.
  if (TREND_WORDS.test(q)) return "month";
  if (areas.length > 1) return "area";
  return "none";
}

/** How wording.ts puts "which area had the most sales" and "the busiest areas". */
export const BUSIEST = "areas by number of sales";
export const asksBusiest = (question: string): boolean => question.toLowerCase().includes(BUSIEST);

/** Any sign that a question is about home sales: money, selling, a kind of home, or a sales measure. */
const SALES_SIGNAL = new RegExp([
  /\b(?:pric\w*|costs?|values?|worth|expensive|cheap\w*|paid|pay|fetch|bought|s[eo]ll\w*|sold|sales?|deals?|transactions?|homes?|propert\w*|median|average)\b/,
  ROOM_WORDS, TYPE_WORDS, REGISTRATION_WORDS, PSF_WORDS, COUNT_WORDS, YEAR_WORDS, TREND_WORDS, RENT_TERMS, YIELD_TERMS,
].map((pattern) => pattern.source).join("|"));

export function demoPlan(question: string): QueryPlan {
  // Building names are blanked out, so "Studio One" isn't read as a studio.
  const located = locate(tidyQuestion(question));
  const q = located.withoutBuildings;
  const { masked } = located;
  const base = {
    areas: [] as string[],
    communities: [] as string[],
    propertyType: "any" as const,
    rooms: "any" as const,
    registration: "any" as const,
    ...defaultDateRange(),
    metric: "median_price" as const,
    groupBy: "none" as const,
  };

  const part = partOfArea(question);
  if (part && !declineReason(masked)) return { status: "unsupported", unsupportedReason: part.reason, ...base };
  const declined = declineReason(masked);
  if (declined) return { status: "unsupported", unsupportedReason: declined, ...base };

  const budget = readBudget(masked);
  const rentAsked = readRent(masked);
  const asking = readAsking(masked);
  const rentLimit = onlyLimits(readRentLimit(masked));
  const size = asking || rentAsked ? null : onlyLimits(readSize(masked));
  const rooms = mentionedRooms(masked);
  for (const [re, reason] of UNSUPPORTED) {
    // "Buy" alone is fine with a price to check. "Should I" still asks for advice.
    // With a budget, "where should I buy" gets the same list of past sales.
    if (re.test(budget ? q.replace(/\bwhere should i\b/g, blank).replace(/\bbuy\b/g, "   ") : asking && !/\b(?:should i|invest\w*|good investment)\b/.test(q) ? q.replace(/\bbuy\b/g, "   ") : q)) return { status: "unsupported", unsupportedReason: reason, ...base };
  }
  const topic = rentTopic(masked);
  if (topic || mentionsRent(masked)) {
    const reason = RENT_UNSUPPORTED.find(([pattern]) => pattern.test(rentAsked ? masked.replace(/\bmy (?=rent|landlord)/g, blank) : masked))?.[1]
      ?? (topic && findRegistration(masked) === "off-plan" ? "Off-plan homes can't be rented until they're finished. Leave out \"off-plan\" to see rents for ready homes." : null);
    if (reason) return { status: "unsupported", unsupportedReason: reason, ...base };
  }
  const futureReason = futureYearReason(q);
  if (futureReason) return { status: "unsupported", unsupportedReason: futureReason, ...base };

  const comparisonReason = comparisonUnsupportedReason(question);
  if (comparisonReason) return { status: "unsupported", unsupportedReason: comparisonReason, ...base };

  const filterReason = filterIntentUnsupportedReason(question);
  if (filterReason) return { status: "unsupported", unsupportedReason: filterReason, ...base };

  if (located.problem) return { status: "unsupported", unsupportedReason: located.problem, ...base };

  const { areas, communities, buildings } = located;
  // With no place, or only one side of a comparison, an unread word is probably
  // a place name. Answering without it would answer a different question.
  const places = areas.length + communities.length + buildings.length;
  const unused = unusedPhrases(question);
  if (unused.length === 0 && places === 0 && rentAsked) return { status: "unsupported", unsupportedReason: rentProblem(rentAsked, masked, 0)!, ...base };
  if (unused.length === 0 && places === 0 && asking) return { status: "unsupported", unsupportedReason: askingProblem(asking, masked, 0)!, ...base };
  if (unused.length > 0 && (places === 0 || (places === 1 && COMPARISON.test(q)))) {
    return { status: "unsupported", unsupportedReason: unknownWordsReason(unused), ...base };
  }
  // A known place isn't enough: "What's the weather in Dubai Marina?" isn't about sales.
  if (unused.length > 0 && !SALES_SIGNAL.test(masked)) {
    return { status: "unsupported", unsupportedReason: `I didn't understand "${unused[0]}". I can only answer questions about home sales and rents, for example "1-bed apartments in JVC".`, ...base };
  }
  const missing = rentAsked ? rentProblem(rentAsked, masked, places) : asking && askingProblem(asking, masked, places);
  if (missing) return { status: "unsupported", unsupportedReason: missing, ...base };
  const rentOnlyArea = topic ? undefined : areas.find(isRentOnlyArea);
  if (rentOnlyArea) return { status: "unsupported", unsupportedReason: `No home sales are recorded in ${tidyName(rentOnlyArea)} for these months, but there are rents. Try "rent in ${tidyName(rentOnlyArea)}".`, ...base };
  // "Annual rent" and "a year" say how rent is paid. They don't ask for a yearly chart.
  const asked = rentAsked || rentLimit ? blankAllRentWords(q).replace(PER_YEAR, blank).replace(PER_MONTH, blank) : blankRentWords(q);
  const changed = topic !== null && /\b(?:increas\w*|decreas\w*|rose|rise|dropped|gone (?:up|down))\b/.test(masked);
  // "Since 2024" asks for each year, even when that is all the data there is.
  const named = topic ? matchDates(asked)?.range : undefined;
  const manyYears = named !== undefined && named.dateFrom.endsWith("-01") && named.dateFrom.slice(0, 4) < named.dateTo.slice(0, 4);
  const contracts = topic === "rent" ? rentContracts(masked) : undefined;
  return {
    status: "ok",
    unsupportedReason: "",
    ...(topic ? { rentals: topic } : {}),
    ...(contracts ? { contracts } : {}),
    ...(rentAsked ? { rentCheck: { amount: rentAsked.amount, monthly: rentAsked.monthly, sizeSqft: rentAsked.sizeSqft, assumed: rentAsked.assumed } } : {}),
    ...(budget?.to ? { budget: budget.to } : {}),
    ...(budget?.from ? { priceFrom: budget.from } : {}),
    ...(budget && buildings.length === 0 && BUILDING_LIST.test(masked) ? { listBuildings: true } : {}),
    ...(rentLimit ? { rentLimit } : {}),
    ...(size ? { size } : {}),
    ...(places === 0 && !topic && q.includes(BUSIEST) ? { busiest: true } : {}),
    ...(rooms.length > 1 ? { compareRooms: rooms as NonNullable<QueryPlan["compareRooms"]> } : {}),
    ...(asking ? { asking: { price: asking.price, perSqft: asking.perSqft, sizeSqft: asking.sizeSqft } } : {}),
    areas,
    communities,
    ...(buildings.length ? { buildings } : {}),
    propertyType: findType(masked),
    rooms: rooms.length > 1 ? "any" : findRooms(masked),
    registration: findRegistration(masked),
    ...findDates(asked),
    metric: topic === "yield" ? "median_price" : findMetric(asked),
    groupBy: changed || manyYears ? "year" : rentAsked ? "none" : COMPARISON.test(asked) && !YEAR_WORDS.test(asked) && places * Math.max(1, rooms.length) > 1 ? "area" : findGroupBy(asked, rooms.length > 1 ? rooms : located.names),
  };
}
