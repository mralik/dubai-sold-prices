// The logo: a pointed arch with three rising towers in its doorway, the tallest in gold.
// Drawn on a 48 by 48 square. After a change, run npm run logo:icons.

export const LOGO = {
  arch: "M6 43V23C6 13.5 13 8 24 3C35 8 42 13.5 42 23V43H36V20H29.5V43H27.2V26H20.8V43H18.5V32H12V43Z",
  tower: "M29.5 43V20H36V43Z",
};
/** With two wider towers, for icons too small to show three. */
export const SMALL_LOGO = {
  arch: "M5 44V23C5 13 12 7.5 24 2.5C36 7.5 43 13 43 23V44H37.5V19H27V44H22V29H11.5V44Z",
  tower: "M27 44V19H37.5V44Z",
};
/** On the dark tile of the icons and preview pictures. */
export const LOGO_COLORS = { tile: "#101923", arch: "#f5f1e8", tower: "#cba970" };
