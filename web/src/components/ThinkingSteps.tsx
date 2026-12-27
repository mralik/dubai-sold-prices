import { Loader2 } from "lucide-react";
import { t } from "../language";

/** Shown until the answer arrives. It names no steps, because the page can't see how far the server is. */
export function ThinkingSteps() {
  return (
    <div className="card px-6 py-6" aria-label={t("Working on your answer")}>
      <p className="flex items-center gap-2.5 text-sm font-medium text-ink-300"><Loader2 className="size-4 animate-spin text-gulf-300" aria-hidden />{t("Checking the records")}</p>
      <div className="mt-5 space-y-3" aria-hidden>
        <div className="h-6 w-4/5 animate-pulse rounded bg-line/[0.06]" />
        <div className="h-4 w-3/5 animate-pulse rounded bg-line/[0.06]" />
        <div className="h-4 w-2/5 animate-pulse rounded bg-line/[0.06]" />
      </div>
    </div>
  );
}
