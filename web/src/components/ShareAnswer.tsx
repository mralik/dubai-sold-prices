import { Check, Link2 } from "lucide-react";
import { useState } from "react";
import type { AskResult } from "../api";
import { t } from "../language";
import { ShareCardButton } from "./ShareCardButton";

/** Sends an answer as an image or a link. Sits right under the answer, for every visitor. */
export function ShareAnswer({ result, shareHref, busy = false }: { result: AskResult; shareHref: string; /** A new answer is loading, so the link and these figures don't match. */ busy?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(shareHref).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => setCopied(false));
  };
  return (
    <div role="group" aria-label={t("Share this answer")} data-share-answer="" className="print:hidden flex gap-2 empty:hidden max-sm:*:flex-1 max-sm:*:px-2">
      <ShareCardButton result={result} link={shareHref} disabled={busy} />
      {shareHref && (
        <button type="button" onClick={copy} disabled={busy} className="focus-ring disabled:cursor-wait inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line/10 bg-night-850 px-5 py-2.5 text-sm font-semibold text-ink-100 hover:border-gulf-400/40 sm:w-auto">
          {copied ? <Check className="size-4 text-gulf-300" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
          <span aria-live="polite">{copied ? t("Link copied") : t("Copy link")}</span>
        </button>
      )}
    </div>
  );
}
