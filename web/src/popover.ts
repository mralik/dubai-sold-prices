/** False in browsers from before 2024, such as iOS 16. There, even asking for ":popover-open" is an error. */
export const hasPopover = (): boolean => typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";

export const isPopoverOpen = (element: Element | null): boolean => hasPopover() && element !== null && element.matches(":popover-open");
