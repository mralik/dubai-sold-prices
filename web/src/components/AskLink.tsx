import type { MouseEvent, ReactNode } from "react";
import { useLanguage } from "../language";
import { questionPath } from "../shareLink";

interface Props { question: string; onAsk: (question: string) => void; className: string; children: ReactNode }

/** Asks a question on this page. A real link, so it also works before the page's code has loaded, or in a new tab. */
export function AskLink({ question, onAsk, className, children }: Props) {
  const language = useLanguage();
  const ask = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onAsk(question);
  };
  return <a href={questionPath(question, language)} rel="nofollow" onClick={ask} className={className}>{children}</a>;
}
