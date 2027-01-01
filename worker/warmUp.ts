// Reads one example question while the Worker starts, so the first visitor's question doesn't
// pay for preparing the word rules, place names and date formats. Arabic questions are read
// through the same rules, so one example serves both languages.
// Nothing here may use the database, AI, the clock or anything random: they don't work during startup.

import { answerPreview } from "../server/answerPreview";

/** False when the example wasn't read. That only means a slower first question, so it never stops the site. */
export async function warmUp(): Promise<boolean> {
  try {
    return await answerPreview("1-bed price in JVC", "en", {}, []) !== null;
  } catch {
    return false;
  }
}
