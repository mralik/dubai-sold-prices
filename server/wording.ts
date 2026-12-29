// Turns everyday wording into the wording the question reader knows.
//
// "ppsf downtwon apts, last 90 days" -> "price per sq ft downtown apartments, last 3 months".
// Place and building names are set aside first, so no rule can change one.
// A corrected place name is reported, so the visitor can see it was a guess.

import { AREA_PATTERNS } from "./areas";
import { COMMUNITY_PATTERNS } from "./communities";
import { DATA_INFO } from "./dataMode";
import { MONEY, placeSpans, unusedWords } from "./demoPlanner";
import { editDistance } from "./spelling";

export interface Clarified {
  text: string;
  /** Misspelled places: what was typed, and the name it was read as. */
  corrected: { typed: string; read: string }[];
}

/** How many letters may be wrong. Short words are too easy to mix up. */
const allowed = (length: number) => (length < 5 ? 0 : length < 8 ? 1 : 2);
/** Real words close to one worth correcting. */
const NOT_TYPOS = new Set(["complete", "completely", "contract", "contractor", "contrast", "contracted", "transaction", "quarters", "quartet", "townhomes", "compares", "comparer", "bedroomed"]);
const isTypo = (typed: string, word: string) => typed !== word && typed[0] === word[0] && editDistance(typed, word, 2) <= allowed(Math.min(typed.length, word.length));

/** Words worth correcting. All are long enough that a near miss is a typo. */
const WORDS = [
  "apartment", "apartments", "bedroom", "bedrooms", "townhouse", "townhouses", "average", "transactions", "secondary", "completed",
  "january", "february", "september", "october", "november", "december", "quarter", "compare", "monthly", "contracts", "rental",
];
/** Common slips in short words, where one wrong letter could be another word. */
const SLIPS: Record<string, string> = {
  cty: "city", ciy: "city", dubia: "dubai", duabi: "dubai", dubay: "dubai", dubi: "dubai", vila: "villa", vilas: "villas", vill: "villa", villla: "villa", vilaa: "villa", vllia: "villa",
  studo: "studio", studoi: "studio", stduio: "studio", sudio: "studio", studioo: "studio", stuido: "studio", studos: "studios", falt: "flat", flta: "flat", falts: "flats",
  prcie: "price", pirce: "price", prise: "price", prices: "prices", pric: "price", priec: "price", pricess: "prices", prics: "prices", slaes: "sales", saels: "sales", slod: "sold",
  yeild: "yield", yeilds: "yields", yild: "yield", renatl: "rental", retn: "rent", meidan: "median", medain: "median", medium: "median", mediam: "median",
  bugdet: "budget", budjet: "budget", buget: "budget", mounth: "month", mounths: "months", monht: "month", augest: "august", agust: "august", tranfer: "transfer", reday: "ready", raedy: "ready",
  morgage: "mortgage", mortage: "mortgage", trasnactions: "transactions", appartement: "apartment", appartements: "apartments", squre: "square", sqaure: "square", betwen: "between", vesus: "versus",
};
/** Ordinary words one letter away from a place name. */
const NOT_PLACES = new Set(["marine", "mariner", "downturn", "median", "medians", "garden", "gardens", "market", "island", "village", "villages", "creeks", "harbour", "harbor", "business", "silicon", "motors", "sports", "studio", "discover", "productions", "international", "investments"]);

const PLACES = [...COMMUNITY_PATTERNS, ...AREA_PATTERNS].map(({ pattern }) => ({ pattern, words: pattern.split(" ") })).filter(({ pattern }) => pattern.length >= 6);
const LONGEST_PLACE = Math.max(...PLACES.map(({ words }) => words.length));

interface Word { text: string; start: number; end: number }
const wordsOf = (q: string): Word[] => [...q.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu)].map((match) => ({ text: match[0], start: match.index, end: match.index + match[0].length }));

/** How far some words are from a place name, or null when they're not a misspelling of it. */
function placeDistance(typed: string[], place: string[], loose = false): number | null {
  if (typed.length !== place.length) return null;
  let total = 0;
  for (const [i, word] of typed.entries()) {
    const target = place[i]!;
    if (word === target) continue;
    if (/\d/.test(word + target) || word[0] !== target[0]) return null;
    // "Lakes Tower" for "Lake Towers".
    if (typed.length > 1 && (word === `${target}s` || target === `${word}s`)) { total += 0.5; continue; }
    if (NOT_PLACES.has(word)) return null;
    const distance = editDistance(word, target);
    if (distance > (loose ? Math.min(3, Math.floor(target.length / 2)) : typed.length > 1 && word.length >= 4 && target.length >= 5 ? (word.length >= 6 ? 2 : 1) : allowed(Math.min(word.length, target.length)))) return null;
    total += distance;
  }
  return total > 0 && (loose || total <= 2.5) ? total : null;
}

/** The place names closest to words the reader couldn't place. */
function closestPlaces(q: string, loose = false): (Word & { place: string; distance: number })[] {
  const unused = unusedWords(q);
  if (unused.length === 0) return [];
  const words = wordsOf(q);
  const isUnused = (word: Word) => unused.some((span) => word.start >= span.start && word.end <= span.end);
  const found: (Word & { place: string; distance: number })[] = [];
  for (let size = Math.min(LONGEST_PLACE, words.length); size > 0; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      const window = words.slice(i, i + size);
      if (!window.some(isUnused)) continue;
      const typed = window.map((word) => word.text);
      for (const { pattern, words: place } of PLACES) {
        const distance = placeDistance(typed, place, loose);
        if (distance !== null) found.push({ text: q.slice(window[0]!.start, window.at(-1)!.end), start: window[0]!.start, end: window.at(-1)!.end, place: pattern, distance });
      }
    }
  }
  // The longest name first, then the nearest one.
  return found.sort((a, b) => b.place.split(" ").length - a.place.split(" ").length || a.distance - b.distance);
}

const titleCase = (name: string) => (name.length <= 4 && !name.includes(" ") ? name.toUpperCase() : name.replace(/(^|[\s-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase()));
const splice = (text: string, span: { start: number; end: number }, replacement: string) => text.slice(0, span.start) + replacement + text.slice(span.end);

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = `(?:${MONTHS.join("|")})`;
const NUMBER = "(?:one|two|three|four|five|six|seven|\\d)";
const DIGITS: Record<string, string> = { one: "1", a: "1", an: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10" };
/** A place name, set aside while the rules run. */
const PLACE = "[\\uE000-\\uF8FF]";
const FOOT = "(?:sq\\.?\\s?ft|sqft|square\\s(?:foot|feet)|foot)";
const [END_YEAR, END_MONTH] = DATA_INFO.to.split("-").map(Number) as [number, number];

type Rule = [pattern: RegExp, replacement: string | ((...match: string[]) => string)];
const rule = (pattern: string, replacement: Rule[1]): Rule => [new RegExp(pattern, "gi"), replacement];

const HOMES: Rule[] = [
  rule("\\b(?:apts?|appts?)\\b\\.?", "apartments"),
  rule("(?<!town\\s?)\\bhouses?\\b(?! (?:price )?index)", "homes"),
  rule(`\\b(${NUMBER})\\s*-?\\s*(?:bed(?:room)?(?:ed|er|ers)|bedders?|bdrm?s?|bedrms?|brm?s?|b\\/?rs?|bhks?|b\\/r|b)\\b`, "$1 bed"),
  rule("\\bstudio (?:flat|unit)s?\\b", "studio apartment"),
];

const STATUS: Rule[] = [
  rule("\\b(?:(?:straight|direct(?:ly)?|bought|buying|new)\\s+)?from (?:the |a )?(?:developers?|builders?)\\b", "off-plan"),
  rule("\\b(?:primary market|new(?:ly)? launch(?:es|ed)?|launch prices?|first[\\s-]sales?)\\b", "off-plan"),
  rule("\\bbrand[\\s-]new (?=.*\\boff[\\s-]?plan\\b)", ""),
  rule("\\b(?:(?:that|which|still)\\s+)?(?:are|is|were)?\\s*(?:not|aren'?t|isn'?t)\\s+(?:yet\\s+)?(?:finished|completed?|built|handed over)(?:\\s+yet)?\\b", " off-plan"),
  rule("\\b(?:still\\s+)?(?:being built|under[\\s-]construction|in construction|unfinished|uncompleted|incomplete|pre[\\s-]?(?:construction|completion|handover|launch)|before (?:completion|handover)|off[\\s-]the[\\s-]plans?)\\b", "off-plan"),
  rule("\\b(off[\\s-]?plan|ready)(?: (?:ones?|homes?|units?|sales))? (?:is |are )?(?:excluded|not included|left out)\\b", "not $1"),
  rule("\\bnot\\s+(?:the\\s+)?(?:new\\s+)?(?:ones?|units?|homes?|apartments?|flats?|villas?)?\\s*off-plan\\b", "not off-plan"),
  rule("\\b(?:already (?:built|finished|completed?)|existing|second[\\s-]?hand|pre[\\s-]owned|previously owned|handed over|move[\\s-]in[\\s-]ready|ready (?:to|for) (?:move|live|occupy)(?:[\\s-]?in)?|finished)\\b", "ready"),
];

const MEASURES: Rule[] = [
  rule("\\bpp(?:sf|sqft|sq ?ft)\\b", "price per sq ft"),
  rule("\\bp\\.?\\s?(?:sqft|sq\\.? ?ft|sqf)\\b", "per sq ft"),
  rule(`(?<!\\d\\s?)\\b(?:by|(?:for\\s+)?(?:a|each|every|one)|per)\\s+(?:${FOOT}|ft)\\b`, "per sq ft"),
  rule(`(?<!\\d\\s?)(?<!per\\s)\\b${FOOT}\\s+(prices?|rates?|costs?|values?)\\b`, "price per sq ft"),
  rule("\\/\\s?(?:ft|foot|square (?:foot|feet))\\b", " per sq ft"),
  rule("\\b(?:quantity|count|tally|total) of (?=sales|deals|transactions|homes|apartments|flats|villas|townhouses|units|properties|studios)", "number of "),
  rule("\\b(?:sales|deals?|transactions?) (?:tall(?:y|ies)|totals?)\\b(?! (?:value|price|amount))", "number of sales"),
  // "Do studios sell a lot?" How fast a home sells isn't in the records, so "quickly" is left alone.
  rule("\\b(?:sell(?:s|ing)?|sold|trad(?:e|es|ed|ing)) (?:a lot|lots|loads|often|frequently|much|well|in (?:big|large|high) numbers)\\b", "number of sales"),
  rule("\\bnumbers? sold\\b", "number of sales"),
  rule("\\b(?:demand|buyer (?:interest|activity)|market activity|turnover)\\b", "number of sales"),
  rule("\\b(?:did|have|has|are|is|were|do)?\\s*(?:the )?(?:sales|deals|transactions|number of sales) (?:been )?(?:pick(?:ed|ing)? up|slow(?:ed|ing)?(?: down)?|pick up|ris(?:e|en|ing)|rose|grow(?:n|ing)?|grew|fall(?:en|ing)?|fell|drop(?:ped|ping)?|increas(?:e|ed|ing)|decreas(?:e|ed|ing)|jump(?:ed|ing)?)\\b", " number of sales trend"),
  rule("\\b(?:busier|quieter)\\b(?! than)", "number of sales trend"),
  rule("\\b(?:more|most|fewer|less) (?:sales|deals|transactions)\\b", "number of sales"),
  rule("\\bhow (?:busy|active|popular) (?:was|is|were|are|has|have)\\b", "number of sales"),
  rule("\\bhow (?:often|frequently) (?:do|does|did)\\b", "number of sales"),
  rule("\\b(?:were|are|was|is) there (?:many|a lot of|lots of|much) (?=sales|deals|transactions|homes|apartments|flats|villas|units)", "how many "),
  rule("\\b(?:no\\.?|nr\\.?|amount) of (?=sales|deals|transactions|homes|apartments|flats|villas|townhouses|units|properties|studios|\\d)", "number of "),
  rule("\\b(?:total|overall)(?: number of)? (?:sales|deals|transactions)\\b(?! (?:value|price|amount))", "number of sales"),
  rule("\\b(?:sales|deal|transaction|trading) (?:volumes?|counts?|numbers|activity|figures count)\\b", "number of sales"),
];

/** "Which area had the most sales", "the busiest areas" and "sales by area" all ask for the same list. Kinds of home are kept. */
const AREA = "(?:areas?|communit(?:y|ies)|places?|neighbou?rhoods?|districts?|locations?)";
const MOST = "(?:the )?(?:most popular|most|highest|largest|biggest|greatest)(?: (?:number|amount|volume)s?(?: of)?)?";
const KIND = "((?:(?:home|homes|house|property|properties|residential|registered|recorded|ready|not off-plan|off-plan|\\d\\+?[ -]?bed(?:room)?s?|studios?|apartments?|flats?|units?|villas?|town ?houses?) )*)";
const SOLD = "(?:sales?|deals|transactions|demand)\\b(?! (?:price|value|rate|amount))(?: (?:volumes?|activity|numbers?))?";
const IN_DUBAI = "(?: (?:in|of|across) dubai)?";
const HAD = "(?: (?:that|which|with|had|has|have|having|got|gets?|saw|sees?|made|recorded|registered|is|are|was|were|by|there))*";
const list = (kind = "") => (/^(?:(?:home|homes|house|property|properties|residential|registered|recorded) )*$/.test(kind) ? "areas by number of sales" : `areas by number of sales of ${kind.trim()}`);
const RANKING: Rule[] = [
  rule(`\\b${AREA}${IN_DUBAI}${HAD} ${MOST} ${KIND}${SOLD}`, (_, kind) => list(kind)),
  rule(`\\b${AREA}${IN_DUBAI}${HAD} (?:sold|sells?) ${MOST}(?: ${KIND.slice(0, -4)} ?)*)?)(?=[ ?.,!]|$)`, (_, kind) => list(kind)),
  rule(`\\bwhere (?:were|are|was|is|did|do|have|has)(?: there)? ${MOST} ${KIND}(?:${SOLD}|(?:get |got |being |been )?(?:sold|sell|selling)\\b)`, (_, kind) => list(kind)),
  rule(`\\b(?:busiest|most (?:active|popular|in[\\s-]demand)|(?:best|top)[\\s-]selling) ${AREA}(?: (?:for|by|in) (?:home |property )?${SOLD}| active)?`, () => list()),
  rule(`\\b${AREA}${IN_DUBAI}${HAD} (?:the )?(?:busiest|most (?:active|popular|in[\\s-]demand))(?: ${SOLD})?`, () => list()),
  rule(`\\btop (?:\\d+ |ten |five |three )?(${KIND.slice(1, -1)})${AREA}${IN_DUBAI} (?:by|for|in) (?:number of |the number of )?${KIND}${SOLD}`, (_, before, kind) => list(`${before ?? ""}${kind ?? ""}`)),
  rule(`\\b(?:(?:the )?(?:number of|most|highest) |how many )?${KIND}${SOLD} (?:by|per|in each|for each|in every) ${AREA}`, (_, kind) => list(kind)),
  rule(`\\b${AREA} (?:ranked|ordered|sorted) by (?:number of )?${SOLD}`, () => list()),
];
/** Rents, prices and mortgages are other questions. */
const NOT_SALES = /\b(?:rent\w*|leas\w*|yields?|tenan\w*|mortgage\w*|loans?|pric\w*|expensive|cheap\w*|develop\w*|build\w*|projects?|towers?)\b/i;

/** "Transactions in JLT" asks for a number, unless the question is also about money. */
const COUNTS = /\b(?:transactions|deals)\b/i;
const MONEY_WORDS = /\b(?:pric\w*|costs?|values?|worth|median|average|how much|per sq|psf|paid|pay|sold for|sell for|rent\w*|yields?|mortgage|how many|number of|count|expensive|cheap\w*)\b|\d\s*(?:m|k|mil|million)\b/i;

/** Not for "how much can my landlord increase the rent". */
const RENT_RULES = /\b(?:landlord|rera|legal(?:ly)?|allowed|cap|(?:increase|raise) (?:my|the))\b/i;
const CHANGES: Rule[] = [
  rule(`^(?:please )?(?:plot|graph|draw|chart)(?= (?:the |me |a )?(?:${PLACE}|monthly|median|average|prices? per|[1-5] bed|studio|apartment|villa|rent))`, "trend"),
  rule("\\b(?:line )?graphs?\\b", "chart"),
  // "How did the villa market in Arabian Ranches do this year"
  rule("\\bhow (?:did|has|have|is|are)\\b(?=[^?]*\\b(?:market|prices?|values?|rents?)\\b[^?]*\\b(?:do|done|doing|fared?|faring|behav(?:ed|ing)|(?:held|holding) up)\\b)", "trend"),
  rule("\\b(?:do|done|doing|fared?|faring|behav(?:ed|ing)|(?:held|holding) up)\\b(?=[^?]*$)(?<=\\btrend\\b[^?]*)", ""),
  rule("\\b(?:patterns?|trajector(?:y|ies)|curve|timeline|progression)\\b", "trend"),
  rule("\\b(?:which way|what direction|in which direction)\\b", "trend"),
  rule("\\b(?:month[\\s-]on[\\s-]month|month[\\s-](?:over|after|to|by)[\\s-]month|mom)\\b", "month by month"),
  rule("\\b(?:year[\\s-](?:over|after)[\\s-]year|yoy)\\b", "year by year"),
  rule("\\b(?:ups and downs|(?:up|better|worse|higher|lower|cheaper|more|less|down)(?: or (?:down|better|worse|higher|lower|cheaper|more|less))? (?:than|on|from|since) (?:it was |they were )?(?:(?:a|one|this time last|last) year(?: ago)?|before|(?:\\d+|two|three|six) months ago)|compared (?:to|with) (?:a year ago|last year|before))\\b", "trend"),
  rule("\\b(?:cool(?:ed|ing)?|heat(?:ed|ing)?|slow(?:ed|ing)?) (?:off|down|up)\\b", "trend"),
  rule("\\b(?:evolv(?:e|ed|ing)|evolution|shift(?:s|ed|ing)?|perform(?:ed|ing|ance)?|peak(?:ed|ing)?|recover(?:ed|ing|y)?|surg(?:e|ed|ing)|spik(?:e|ed|ing)|jump(?:ed|ing|s)?|plung(?:e|ed|ing)|slump(?:ed|ing)?|tumbl(?:e|ed|ing)|stabl(?:e|ised|ilising)|steady|momentum|volatil(?:e|ity)|correct(?:ion|ing)|swings?|hold(?:ing)? (?:their |its )?value|losing value|gain(?:ed|ing)? value|(?:market|prices?) doing)\\b", "trend"),
  rule("\\b(?:every(?: single)?|each single|by the) month\\b", "month by month"),
  rule("\\bprice history(?=.*\\bmonth by month\\b)", "price trend"),
  rule("\\b(?:up or down|heading|headed|movements?|growth|direction|fluctuat\\w*|climb(?:ed|ing|s)?|soften(?:ed|ing)?|appreciat\\w*|depreciat\\w*|increas(?:e|es|ed|ing)|decreas(?:e|es|ed|ing)|dropp(?:ed|ing)|dip(?:s|ped|ping)?|declin(?:e|ed|es|ing)|gone (?:up|down)|(?:go|goes|went|come|came|coming) (?:up|down)|(?:got|gotten|getting|become|becoming|became) (?:(?:much|any|a lot|a bit) )?(?:more expensive|less expensive|cheaper|pricier|dearer|higher|lower))\\b", "trend"),
  rule("\\bpric(?:es|e) (?:have |has )?mov(?:ed|ing)\\b", "price trend"),
];

const RENTS: Rule[] = [
  rule(`(?<!\\bmy )\\blandlords? (?:(?:are|usually|typically|normally|currently) )*(?:get(?:ting)?|earn(?:ing)?|mak(?:e|ing)|receiv(?:e|ing)|charg(?:e|ing)|collect(?:ing)?|ask(?:ing)?(?: for)?|want(?:ing)?)\\b(?!.*${MONEY})`, "rent"),
  rule("\\b(?:to|for) let\\b", "for rent"),
  rule("\\blet(?:ting)? (?=prices?|rates?|values?|costs?)", "rent "),
  rule("\\blettings?\\b", "rent"),
  rule("\\b(?:and |then )?(?:rent(?:ing)?|let(?:ting)?) (?:it|them|this|that) out\\b(?=.*(?:percent|%|return|make|earn|yield))", "rental yield"),
  rule("(?:\\b(?:what|which|how many)\\s+)?(?:\\bpercent(?:age)?\\b|%)(?: (?:do|would|can|could|will) (?:i|we|you) (?:make|earn|get))?", "yield"),
  rule("\\bcap rates?\\b", "gross yield"),
  rule("\\b(?:returns? on (?:my |an? |the )?investments?|investment returns?|rental returns?|(?:percentage|annual|yearly) returns?|returns?)\\b", "rental yield"),
  rule("\\bnet rental yield\\b", "net yield"),
];

const DATES: Rule[] = [
  // "From early 2025 to July 2025"
  rule("\\b(from|between) (?:the )?(start|beginning|early|mid(?:dle)?|late|end)(?: of)?[\\s-](20\\d\\d) (to|until|till|and)\\b(?! (?:now|today|date))", (_, from, part, year, to) => `${from} ${/^(?:start|beginning|early)$/i.test(part!) ? "january" : /^mid/i.test(part!) ? "july" : "october"} ${year} ${to}`),
  // "From mid 2025 till now" starts part way through the year, and doesn't end there.
  rule("\\b(?:from|since|after|starting(?: from| in)?) (?:the )?(start|beginning|early|mid(?:dle)?|late|end)(?: of)?[\\s-](20\\d\\d)(?: (?:onwards?|on|forwards?|(?:till|until|to|up to) (?:now|today|date)))?\\b(?! (?:to|until|till|and))", (_, part, year) => `since ${/^(?:start|beginning|early)$/i.test(part!) ? "january" : /^mid/i.test(part!) ? "july" : "october"} ${year}`),
  rule("\\b(?:the )?mid(?:dle of)?[\\s-](20\\d\\d)\\b", "from may to august $1"),
  // "2025 versus 2026" compares two years, not two places.
  rule("\\b(20\\d\\d) (?:vs?\\.?|versus|against|compared (?:to|with)) (20\\d\\d)\\b", (_, a, b) => `${[a, b].sort().join(" to ")} year by year`),
  rule("\\b(?:just |only )?(?:in |for )?this month\\b", `in ${MONTHS[END_MONTH - 1]} ${END_YEAR}`),
  rule("\\b(last|past|previous) (?:eighteen|18)[\\s-]months\\b", "$1 18 months"),
  rule("\\b(last|past|previous) (?:twenty[\\s-]four|24)[\\s-]months\\b", "$1 24 months"),
  rule("\\b(?:back|latter) half\\b", "second half"), rule("\\bfront half\\b", "first half"),
  // The latest summer in the data, once June has been reached.
  rule("\\b(?:this|last|the) summer\\b(?! (?:of )?20\\d\\d)", (whole) => `in summer ${/^last/i.test(whole!) && END_MONTH < 9 || END_MONTH < 6 ? END_YEAR - 1 : END_YEAR}`),
  rule("\\b(?:the )?year before last\\b", `${END_YEAR - 2}`),
  rule("\\b(two|three|four|five|\\d) years ago\\b", (_, count) => `${END_YEAR - Number(DIGITS[count!.toLowerCase()] ?? count)}`),
  rule(`\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?=${MONTH}\\b)`, ""),
  rule(`\\b(${MONTH}) \\d{1,2}(?:st|nd|rd|th)?,? (?=20\\d\\d)`, "$1 "),
  rule("(?<![\\d/.-])(?:\\d{1,2}[/.-])?(0?[1-9]|1[0-2])[/.-](20\\d\\d)\\b(?!\\s*[-/])", (_, month, year) => `${MONTHS[Number(month) - 1]} ${year}`),
  rule("\\b(20\\d\\d)-(0[1-9]|1[0-2])\\b", (_, year, month) => `${MONTHS[Number(month) - 1]} ${year}`),
  // "Q1 this year", "the second half of last year", "since March last year"
  rule(`\\b(${MONTH}|q[1-4]|h[12]|(?:first|second|third|fourth|last|1st|2nd|3rd|4th) (?:quarter|qtr|half)|spring|summer|autumn|end|start|beginning|late|early)(?: (?:of|in))? (this|last) year\\b`, (_, part, which) => `${part}${/^(?:end|start|beginning)$/i.test(part!) ? " of" : ""} ${which!.toLowerCase() === "this" ? END_YEAR : END_YEAR - 1}`),
  rule("\\b(?:last|past|previous) (?:week|fortnight|few weeks|couple of weeks|two weeks)\\b", "last month"),
  ...MONTHS.filter((month) => month !== "may").map((month) => rule(`\\b${month === "september" ? "sept?" : month.slice(0, 3)}\\b\\.?(?=\\s*(?:'?\\d\\d|-|–|to|until|and|,|$|\\?))`, month)),
  rule(`\\b(${MONTH}|q[1-4]|h[12])\\s*'?(2[0-9])\\b(?!\\d)`, "$1 20$2"),
  rule(`\\b(${MONTH})\\s*[-–/,]\\s*(20\\d\\d)\\b`, "$1 $2"),
  rule("\\b1st\\b", "first"), rule("\\b2nd\\b", "second"), rule("\\b3rd\\b", "third"), rule("\\b4th\\b", "fourth"),
  rule("\\b(20\\d\\d)\\s*[-,]?\\s*(q[1-4]|h[12])\\b", "$2 $1"),
  rule("\\b(first|second|third|fourth|last) (?:qtr|quarter),? (?:of |in )?(?=20\\d\\d)", (_, part) => `${part === "last" ? "fourth" : part} quarter of `),
  rule("\\b(?:the )?(?:first|opening) (\\d|two|three|four|five|six|seven|eight|nine) months of (20\\d\\d)\\b", (_, count, year) => `from january to ${MONTHS[Number(DIGITS[count!.toLowerCase()] ?? count) - 1]} ${year}`),
  rule("\\b(?:the )?(?:end of|late|closing months of) (20\\d\\d)\\b", "q4 $1"),
  rule("\\b(?:the )?(?:start of|beginning of|early) (20\\d\\d)\\b", "q1 $1"),
  rule("\\b(?:the )?spring (?:of )?(20\\d\\d)\\b", "from march to may $1"),
  rule("\\b(?:the )?summer (?:of )?(20\\d\\d)\\b", "from june to august $1"),
  rule("\\b(?:the )?autumn (?:of )?(20\\d\\d)\\b", "from september to november $1"),
  rule("\\b(last|past|previous) (?:a )?couple of months\\b", "$1 2 months"),
  rule("\\b(last|past|previous) few months\\b", "$1 3 months"),
  rule("\\b(last|past|previous) few years\\b", "$1 3 years"),
  rule("\\b(last|past|previous) (\\d{2,3}) days\\b", (_, last, days) => `${last} ${Math.max(1, Math.round(Number(days) / 30))} months`),
  rule("\\b(last|past|previous) (\\d{1,2}) weeks\\b", (_, last, weeks) => `${last} ${Math.max(1, Math.round(Number(weeks) / 4.35))} months`),
  rule("\\b(last|past|previous) (\\d{1,2})[\\s-]month\\b(?: period)?", "$1 $2 months"),
  rule("\\b(last|past|previous) half[\\s-](?:a[\\s-])?year\\b", "$1 6 months"),
  rule("\\b(last|past|previous) (?:one |1 )year\\b", "$1 12 months"),
  rule("\\b(?:so far (?:this year|in 20\\d\\d)|year[\\s-]to[\\s-]date|since the start of (?:the|this) year)\\b", "this year"),
  rule(`\\b(?:from|after|starting|as of) (${MONTH} 20\\d\\d|20\\d\\d) (?:onwards?|on|forwards?|till now|until now|to now|to date)\\b`, "since $1"),
];

/** "In September" is the latest September in the data. */
function datesWithoutYear(text: string): string {
  if (/\b20\d\d\b/.test(text)) return text;
  const withYear = (name: string) => `${name} ${MONTHS.indexOf(name.toLowerCase()) < END_MONTH ? END_YEAR : END_YEAR - 1}`;
  return text
    .replace(new RegExp(`\\b(${MONTH}) (to|until|through|and|-|–) (${MONTH})\\b(?! 20\\d\\d)`, "gi"), (_, from: string, to: string, end: string) => `${from} ${to} ${withYear(end)}`)
    .replace(new RegExp(`\\b(in|since|during|for|from) (?:last )?(${MONTH})\\b(?! (?:20\\d\\d|to|until|through|and|-|–))`, "gi"), (_, before: string, name: string) => `${before} ${withYear(name)}`);
}

const AMOUNTS: Rule[] = [
  rule("\\b(?:a |1 |one )?(?:quarter of a|quarter) million\\b", "0.25 million"),
  rule("\\bhalf (?:a )?million\\b", "0.5 million"),
  rule("\\b(\\d+|a|one|two|three|four|five|six|seven|eight|nine|ten) million and a half\\b", (_, count) => `${DIGITS[count!.toLowerCase()] ?? count}.5 million`),
  rule("\\b(\\d+|one|two|three|four|five|six|seven|eight|nine|ten) and a half million\\b", (_, count) => `${DIGITS[count!.toLowerCase()] ?? count}.5 million`),
  rule("\\b(an?|one|two|three|four|five|six|seven|eight|nine|ten) (?=million\\b)", (_, count) => `${DIGITS[count!.toLowerCase()]} `),
];

const PRICE = `(${MONEY})(?!\\s*(?:sq|per|psf|a month|cheque))`;
const BUDGETS: Rule[] = [
  rule(`\\b(?:any(?:thing|where)?|something|some place|somewhere) (?:going |available |listed |sold )?(?=(?:for )?(?:under|below|less than|cheaper than|up to|within|between|around|over|above) ${MONEY})`, "homes "),
  rule("\\b(?:which|what) (?:areas?|communit(?:y|ies)|places?|neighbou?rhoods?|locations?) (?:(?:would|could|can|might|will) )?(?:fits?|suits?|works?|match(?:es)?)(?: (?:me|us|that|this|it|(?:my|our|that|this) budget))?\\b", "where can i buy"),
  rule(`\\b(?:will|would|can|could|does|do|is) ${PRICE}\\s+(?:be )?(?:(?:get|buy) (?:me|us)|enough(?: to buy| for)?|get|buy)\\b`, "what can i get for $1"),
  rule(`\\b(?:i|we)(?:'?ve| have)?(?: got)? (?:about |around )?${PRICE} (?:to spend|to play with|saved|cash|in cash|available)\\b`, "my budget is $1"),
  rule(`\\b(?:i|we)(?:'?ve got| have got| have) (?:about |around )?${PRICE}`, "my budget is $1"),
  rule(`\\bwith ${PRICE}`, "budget $1"),
  rule(`\\b(?:looking to spend|happy to spend|can spend|spend|spending) (?:about |around |up to )?${PRICE}`, "budget $1"),
  rule("\\b(?:somewhere|anywhere|a place) (?:to|i can) (?:buy|get|find)\\b", "where can i buy"),
];
/** "How much do people buy villas for" asks a price too. */
const PRICE_QUESTION = /\b(?:how much|pric\w*|costs?|what (?:do|did|does|would)|paid|pay|yields?|usual|typical|average|median)\b/i;
/** Wanting to buy is only a way to ask the price. Asking whether to buy is still advice. */
const BUYING: Rule = rule("\\b(?:(?:looking|wanting|want|hoping|planning|trying|need|costs?|much|prices?|wanna|like|going|interested|thinking)\\s+(?:to|of|about|for|in)\\s+(?:buy(?:ing)?|purchas(?:e|ing))|wanna buy)\\b", "price");
const ADVICE = /\b(?:should|good (?:idea|time)|worth (?:it|buying)|better to|wise|smart|now or|recommend|invest\w*)\b/i;

const FAIR: Rule = rule("\\b(?:over[\\s-]?pay(?:ing)?|(?:being |getting |been )?ripped[\\s-]off|rip[\\s-]?off|over the odds|sounds? (?:right|fair|ok|okay|reasonable|about right)|(?:the )?right price|(?:a )?(?:good|bad|great|fair) (?:deal|value|buy)|a steal|a lot|justified|worth it|too (?:steep|pricey|dear)|steep)\\b", "fair");
const HAS_AMOUNT = new RegExp(`${MONEY}|\\d\\s*(?:per sq|psf|a month|per month)`, "i");

const RIVALS: Rule[] = [
  // Which costs less is a fact about past prices. Whether to buy at all, or to rent, is left for the reader to decline.
  rule("\\b(cheaper|pricier|dearer|(?:less|more) expensive|costs? (?:less|more)) (?:(?:for (?:me|us) )?to (?:buy|purchase|get)|buying)\\b(?! (?:or|than|vs\\.?|versus)\\b)(?!.*\\brent)", "$1"),
  rule("\\b(?:stacks?|measures?|holds?) up (?:against|to|with)\\b", "vs"),
  rule(`(?<=${PLACE}) v\\.? (?=${PLACE})`, " vs "),
  rule("\\b(?:price )?gap between\\b", "price difference between"),
];

const apply = (text: string, rules: Rule[]) => rules.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement as string), text);

/** Runs the rules with every place name set aside. */
function rephrase(text: string): string {
  const names: string[] = [];
  let held = "";
  let at = 0;
  for (const span of placeSpans(text)) {
    held += text.slice(at, span.start) + String.fromCharCode(0xe000 + names.length);
    names.push(text.slice(span.start, span.end));
    at = span.end;
  }
  held = apply(held + text.slice(at), [...HOMES, ...STATUS]);
  // With a price limit, the areas are already listed by their number of sales.
  if (names.length === 0 && !NOT_SALES.test(held)) held = HAS_AMOUNT.test(held) ? apply(held, RANKING).replace("areas by number of sales", "areas with sales") : apply(held, RANKING);
  held = apply(held, [...MEASURES, ...RENTS, ...RIVALS, ...DATES, ...AMOUNTS, ...BUDGETS]);
  held = datesWithoutYear(held);
  if (!ADVICE.test(held)) {
    held = apply(held, [BUYING]);
    if (PRICE_QUESTION.test(held) && !HAS_AMOUNT.test(held) && !/\bwho\b/i.test(held)) held = held.replace(/\b(?:(?:i|we|people|buyers|others|they|someone) )?(?:to )?(?:buy(?:ing)?|purchas(?:e|ing))\b/gi, "");
  }
  // Between two named places, "the cheapest" only asks for a comparison.
  if (names.length > 1) held = held.replace(/\b(?:(?:the )?(?:cheapest|priciest|dearest)|(?:the )?(?:most|least) expensive|(?:the )?(?:highest|lowest)(?= (?:rents?|prices?|yields?|rental)))\b/gi, "compare");
  if (HAS_AMOUNT.test(held)) held = apply(held, [FAIR]);
  else if (!RENT_RULES.test(held)) held = apply(held, CHANGES);
  if (COUNTS.test(held) && !MONEY_WORDS.test(held)) held = held.replace(COUNTS, "number of $&");
  return held.replace(new RegExp(PLACE, "g"), (mark) => names[mark.charCodeAt(0) - 0xe000] ?? "").replace(/\s+/g, " ").trim();
}

/** The question in words the reader knows. Text it has no rule for is left alone. */
export function clarify(question: string): Clarified {
  let text = question.replace(/\s+/g, " ").trim();
  // A few letters change length in lower case, and positions have to match.
  if (text.toLowerCase().length !== text.length) text = text.toLowerCase();
  const corrected: Clarified["corrected"] = [];

  for (const word of wordsOf(text.toLowerCase()).filter((candidate) => !placeSpans(text).some((span) => candidate.start < span.end && candidate.end > span.start)).reverse()) {
    const fixed = Object.hasOwn(SLIPS, word.text) ? SLIPS[word.text]! : WORDS.includes(word.text) ? word.text : NOT_TYPOS.has(word.text) ? undefined : WORDS.find((known) => known.length >= 7 && isTypo(word.text, known));
    if (fixed && fixed !== word.text) text = splice(text, word, fixed);
  }
  text = rephrase(text);
  // At most four places are compared, so at most four are corrected.
  for (let i = 0; i < 4; i++) {
    const [best] = closestPlaces(text.toLowerCase());
    if (!best) break;
    corrected.push({ typed: text.slice(best.start, best.end), read: titleCase(best.place) });
    text = splice(text, best, best.place);
  }
  // "V" and "or" between places are only clear once both names are known.
  if (corrected.length > 0) text = rephrase(text);
  return { text, corrected };
}

/** Said with the answer, so a wrong guess is easy to spot. */
export const correctionNote = ({ typed, read }: Clarified["corrected"][number]): string => `I read "${typed}" as ${read}.`;

/** The question again with a similar place name, for each of the nearest ones. */
export function similarPlaces(question: string): string[] {
  const q = question.replace(/\s+/g, " ").trim();
  const seen = new Set<string>();
  return closestPlaces(q.toLowerCase(), true)
    .sort((a, b) => a.distance / a.place.length - b.distance / b.place.length)
    .filter(({ place }) => !seen.has(place) && seen.add(place))
    .slice(0, 3)
    .map((match) => splice(q, match, titleCase(match.place)));
}
