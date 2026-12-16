/**
 * One system for the header's right-hand actions: every control is 40px tall and fully rounded.
 * Utility icons (saved, alerts, cart) are borderless and only show a soft fill on hover, so the
 * filled "Log in" pill is the one strong element and "Register" the single outlined one.
 */
export const HEADER_ICON_BTN =
  "relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const HEADER_ICON_BTN_ACTIVE = "bg-surface-muted";
/** Text pill shared by "Start selling", "Register" and "Log in": same height, radius, size and weight. */
export const HEADER_PILL = "h-10 rounded-full px-5 text-sm font-semibold";
