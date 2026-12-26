import { t } from "../language";

/** The first stop with the Tab key: jumps past the menu to the part with id "main". */
export function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(event) => {
        // Some pages keep the visitor's choices after the "#", so the address must not change.
        event.preventDefault();
        const main = document.getElementById("main");
        main?.focus({ preventScroll: true });
        main?.scrollIntoView({ block: "start" });
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-gulf-400 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-night-900"
    >
      {t("Skip to content")}
    </a>
  );
}
