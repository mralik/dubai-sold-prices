// Commas in typed amounts. "1,2M" means 1.2 million to many visitors, but dropping the comma made it 12 million.
// Used by the page and the server, so it holds no data.

const DIGIT = "[0-9٠-٩]";
const COMMA = "[,٬،]";
const MILLION = "(?:mn?|mil|millions?|مليون|ملايين)(?![a-z\\u0621-\\u064a])";
const THOUSAND = "(?:k|thousand|ألف|آلاف|الف)(?![a-z\\u0621-\\u064a])";
const SIZE = "(?:sq|m2|m²|met(?:re|er)|متر|م²|قدم)";
/** The start of a number with one comma in it. */
const ONE_COMMA = `(?<![0-9٠-٩.,٫٬])(${DIGIT}{1,4})${COMMA}`;
const RULES = [
  // Three digits after the comma would make thousands of millions, which no home costs.
  new RegExp(`${ONE_COMMA}(${DIGIT}{1,3})(?=\\s*${MILLION})`, "gi"),
  new RegExp(`${ONE_COMMA}(${DIGIT}{1,2})(?=\\s*(?:${THOUSAND}|${SIZE}))`, "gi"),
  // "between 1,2 and 1,5 million"
  new RegExp(`${ONE_COMMA}(${DIGIT}{1,2})(?=\\s*(?:and|to|-|–|إلى|الى|و)\\s*${DIGIT}+(?:[.٫]${DIGIT}+)?\\s*(?:${MILLION}|${THOUSAND}))`, "gi"),
];

/** Turns a comma that can only be a decimal one into a point: "1,2M" is 1.2M. Thousands keep theirs, and the text keeps its length. */
export const decimalCommas = (text: string): string =>
  RULES.reduce((now, rule) => now.replace(rule, (_, whole: string, part: string) => `${whole}${/[٠-٩]/.test(whole) ? "٫" : "."}${part}`), text)
    // 1.200.000 is how the same visitors write thousands.
    .replace(/(?<![\d.,])\d{1,3}(?:\.\d{3}){2,}(?![\d.,]*\d)/g, (number) => number.replace(/\./g, ","));

/** "1,2" with nothing after it could be 1.2 million or a slip, so it isn't guessed. */
export const isUnclearNumber = (text: string): boolean => new RegExp(`^\\D*${ONE_COMMA}${DIGIT}{1,2}\\s*(?:aed|درهم)?\\s*$`, "i").test(text);
