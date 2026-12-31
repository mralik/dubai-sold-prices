// Home types and bedrooms in Arabic. Also used by the page.

import { ANY_VILLA_NAME } from "../buildingFitRows";

export const TYPES: Record<string, [the: string, a: string]> = {
  properties: ["العقارات", "عقارات"], homes: ["المنازل", "منازل"], home: ["المنازل", "منازل"], apartments: ["الشقق", "شقق"], apartment: ["الشقق", "شقق"], villas: ["الفلل", "فلل"], villa: ["الفلل", "فلل"], townhouses: ["منازل التاون هاوس", "منازل تاون هاوس"], townhouse: ["منازل التاون هاوس", "منازل تاون هاوس"],
};
const ROOMS: Record<string, string> = { "1": "بغرفة نوم واحدة", "2": "بغرفتي نوم", "3": "بثلاث غرف نوم", "4": "بأربع غرف نوم", "5+": "بخمس غرف نوم أو أكثر" };
const HOMES = /^(?:(off-plan|ready) )?(?:(studios?|Studio)|(?:([1-4]|5\+)[- ]bed(?:room)?))?(?:(?:^| |(?<= ))(properties|homes?|apartments?|villas?|townhouses?))?$/;

/** "ready 1-bedroom apartments" -> "الشقق الجاهزة بغرفة نوم واحدة", or without "the" when `definite` is false. */
export function arabicHomes(text: string, definite = true): string | null {
  if (text === ANY_VILLA_NAME) return "فلل بأي عدد من غرف النوم";
  const match = HOMES.exec(text);
  if (!match || !text) return null;
  const [, status, studio, rooms, type] = match;
  if (!studio && !rooms && !type) return null;
  const homes = studio && (!type || /^(?:apartment|properties)/.test(type)) ? (definite ? "شقق الاستوديو" : "شقق استوديو")
    : `${(TYPES[type ?? "properties"])![definite ? 0 : 1]}${studio ? " استوديو" : ""}`;
  return [homes, status === "off-plan" ? "على الخارطة" : status === "ready" ? (definite ? "الجاهزة" : "جاهزة") : "", rooms ? ROOMS[rooms] : ""].filter(Boolean).join(" ");
}
