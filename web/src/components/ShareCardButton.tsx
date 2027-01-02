import { Check, ImageDown, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AskResult } from "../api";
import { APP_NAME, canShareCard, CARD_COLORS } from "../shareCard";
import { useTheme } from "../theme";
import { PriceCard, type CardVariant } from "./PriceCard";
import { t } from "../language";
import { holdKeyboard } from "../popup";

function fileName(question: string, variant: CardVariant): string {
  const slug = question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "price-card";
  return `${slug}-${variant}.png`;
}

export function ShareCardButton({ result, link = "", tone = "gold", disabled = false }: { result: AskResult; /** Opens this answer. It goes under the caption, as an address in the picture can't be tapped. */ link?: string; tone?: "gold" | "quiet" | "compact"; disabled?: boolean }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [variant, setVariant] = useState<CardVariant>("square");
  const [scale, setScale] = useState(0.34);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const allowed = canShareCard(result);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const release = holdKeyboard(popupRef.current!, () => setOpen(false), { back: buttonRef.current });
    return () => {
      document.body.style.overflow = previous;
      release();
    };
  }, [open]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!open || !frame) return;
    const update = () => setScale(frame.clientWidth / 1080);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [open, variant]);

  if (!allowed) return null;

  const share = async () => {
    const node = cardRef.current?.firstElementChild as HTMLElement | null;
    if (!node) return;
    setBusy(true);
    setNote("");
    try {
      const { toBlob } = await import("html-to-image");
      const height = variant === "square" ? 1080 : 1920;
      // Straight to a file. Reading a data: address with fetch() is blocked by the security policy.
      const blob = await toBlob(node, {
        pixelRatio: 1,
        width: 1080,
        height,
        canvasWidth: 1080,
        canvasHeight: height,
        style: { transform: "none" },
      });
      if (!blob) throw new Error("The browser made no image.");
      const file = new File([blob], fileName(result.question, variant), { type: "image/png" });
      const caption = result.filtered ? result.answer?.headline ?? result.question : result.question;
      const payload = { files: [file], title: t(APP_NAME), text: link ? `${caption}\n${link}` : caption };
      const canUseShare = typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare(payload);
      if (canUseShare) {
        try {
          await navigator.share(payload);
          setNote("Shared.");
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
        }
      }
      const download = document.createElement("a");
      download.href = URL.createObjectURL(blob);
      download.download = file.name;
      download.click();
      window.setTimeout(() => URL.revokeObjectURL(download.href), 10_000);
      setNote("Image saved.");
    } catch {
      setNote("Could not create the image. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const height = variant === "square" ? 1080 : 1920;
  const buttonClass = tone === "compact"
    ? "focus-ring inline-flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-xl border border-line/10 bg-night-850 px-1 text-xs font-medium text-ink-300"
    : tone === "gold"
      ? "focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line/10 bg-night-850 px-5 py-2.5 text-sm font-semibold text-ink-100 hover:border-gulf-400/40 sm:w-auto"
      : "focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line/10 bg-night-850 px-3 text-sm font-medium text-ink-300 hover:bg-line/5";

  return (
    <>
      <button ref={buttonRef} type="button" disabled={disabled} onClick={() => { setNote(""); setOpen(true); }} className={`${buttonClass} disabled:cursor-wait`}>
        <Share2 className="size-4" aria-hidden /> {t("Share card")}
      </button>
      {open && createPortal(
        <div ref={popupRef} className="fixed inset-0 z-[80] overflow-x-hidden outline-none overflow-y-auto bg-night-900/80 px-3 py-4 backdrop-blur-sm sm:px-6" role="dialog" aria-modal="true" aria-labelledby="share-card-title">
          <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="share-card-title" className="font-display text-lg font-bold text-ink-100">{t("Share card")}</h2>
              <div className="flex rounded-xl border border-line/10 p-1" role="group" aria-label={t("Card shape")}>
                {(["square", "story"] as const).map((option) => (
                  <button key={option} type="button" aria-pressed={variant === option} onClick={() => setVariant(option)} className={`focus-ring min-h-10 rounded-lg px-3 text-sm font-semibold capitalize ${variant === option ? "bg-gold-400 text-on-accent" : "text-ink-300"}`}>
                    {option === "square" ? t("Square") : t("Story")}
                  </button>
                ))}
              </div>
            </div>
            <div ref={frameRef} dir="ltr" className="mx-auto w-full max-w-[680px] overflow-hidden rounded-2xl">
              <div style={{ height: height * scale, overflow: "hidden" }}>
                <div ref={cardRef} style={{ width: 1080, transform: `scale(${scale})`, transformOrigin: "top left" }}>
                  <PriceCard result={result} variant={variant} colors={CARD_COLORS[theme]} />
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void share()} disabled={busy} className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl bg-gulf-400 px-4 text-sm font-semibold text-on-accent hover:brightness-110 disabled:opacity-60">
                <ImageDown className="size-4" aria-hidden /> {busy ? t("Preparing…") : t("Share image")}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="focus-ring min-h-11 rounded-xl border border-line/10 px-4 text-sm font-medium text-ink-300">{t("Close")}</button>
              {note && <p className="inline-flex items-center gap-1.5 text-sm text-ink-300" aria-live="polite">{note === "Shared." || note === "Image saved." ? <Check className="size-4 text-gulf-300" aria-hidden /> : null}{t(note)}</p>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
