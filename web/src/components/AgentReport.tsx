import { FileText } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { countReport, type AskResult } from "../api";
import { reportKind, type AgentDetails } from "../report";
import { t } from "../language";

const ReportView = lazy(() => import("./ReportView"));
const STORAGE_KEY = "dubai-sold-prices-agent";
const EMPTY_AGENT: AgentDetails = { name: "", agency: "", note: "" };

/** Only the name and agency are kept. A note is for one client, so it must never turn up in the next one's report. */
const saveAgent = ({ name, agency }: AgentDetails): void => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, agency })); } catch { /* storage blocked */ }
};

function loadAgent(): AgentDetails {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<AgentDetails> | null;
    if (!parsed) return EMPTY_AGENT;
    const agent = {
      name: typeof parsed.name === "string" ? parsed.name : "",
      agency: typeof parsed.agency === "string" ? parsed.agency : "",
      note: "",
    };
    // Older visits also saved the note.
    if ("note" in parsed) saveAgent(agent);
    return agent;
  } catch {
    return EMPTY_AGENT;
  }
}

export function AgentReport({ result, shareHref = "", filters = "" }: { result: AskResult; shareHref?: string; /** The chosen filters, as text. Changing one clears the note. */ filters?: string }) {
  const [formOpen, setFormOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [agent, setAgent] = useState<AgentDetails>(loadAgent);
  const preview = useRef<HTMLButtonElement>(null);
  const canReport = reportKind(result) !== null;

  // Another filter can mean another client. The name and agency stay as typed.
  useEffect(() => setAgent((current) => (current.note ? { ...current, note: "" } : current)), [filters]);

  useEffect(() => {
    if (!reportOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The keyboard and screen readers stay in the report, which opens outside the page's root.
    const page = document.getElementById("root");
    page?.toggleAttribute("inert", true);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReportOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      page?.toggleAttribute("inert", false);
      preview.current?.focus();
    };
  }, [reportOpen]);

  if (!canReport) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = { name: agent.name.trim(), agency: agent.agency.trim(), note: agent.note.trim() };
    if (!clean.name) return;
    setAgent(clean);
    saveAgent(clean);
    countReport();
    setReportOpen(true);
  };

  return (
    <section className="card px-5 py-5 sm:px-7 print:hidden" aria-labelledby="report-action-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="report-action-heading" className="text-sm font-semibold text-ink-100">{t("Create a report for a client")}</h2>
          <p className="mt-1 text-xs text-ink-400">{t("Turn this answer into a branded, printable report.")}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <button
            type="button"
            onClick={() => setFormOpen((open) => !open)}
            aria-expanded={formOpen}
            className="focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gold-400 px-5 py-2.5 text-sm font-semibold text-on-accent transition hover:brightness-110 sm:w-auto"
          >
            <FileText className="size-4" aria-hidden />
            {t("Create client report")}
          </button>
        </div>
      </div>

      {formOpen && (
        <form onSubmit={submit} className="mt-5 grid gap-4 border-t border-line/[0.07] pt-5 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm text-ink-300">
            {t("Agent name")} <span className="text-ink-500">*</span>
            <input
              required
              autoComplete="name"
              value={agent.name}
              onChange={(event) => setAgent((current) => ({ ...current, name: event.target.value }))}
              className="focus-ring min-h-11 rounded-xl border border-line/10 bg-night-800 px-3 text-ink-100 placeholder:text-ink-500"
              placeholder={t("Your name")}
            />
          </label>
          <label className="grid gap-1.5 text-sm text-ink-300">
            {t("Agency")} <span className="text-xs text-ink-500">{t("optional")}</span>
            <input
              value={agent.agency}
              onChange={(event) => setAgent((current) => ({ ...current, agency: event.target.value }))}
              className="focus-ring min-h-11 rounded-xl border border-line/10 bg-night-800 px-3 text-ink-100 placeholder:text-ink-500"
              placeholder={t("Agency name")}
            />
          </label>
          <label className="grid gap-1.5 text-sm text-ink-300 sm:col-span-2">
            {t("Note to the client")} <span className="text-xs text-ink-500">{t("optional")}</span>
            <textarea
              rows={3}
              maxLength={400}
              value={agent.note}
              onChange={(event) => setAgent((current) => ({ ...current, note: event.target.value }))}
              className="focus-ring resize-y rounded-xl border border-line/10 bg-night-800 px-3 py-2.5 text-ink-100 placeholder:text-ink-500"
              placeholder={t("Add context or a recommendation for your client.")}
            />
          </label>
          <p className="text-xs leading-relaxed text-ink-500 sm:col-span-2">{t("Your name and agency are saved only in this browser. The note isn't saved. None of it is sent to this site.")}</p>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button ref={preview} type="submit" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-xl bg-gulf-400 px-4 py-2 text-sm font-semibold text-on-accent hover:brightness-110">
              {t("Preview report")}
            </button>
            <button type="button" onClick={() => setFormOpen(false)} className="focus-ring min-h-10 rounded-xl border border-line/10 px-4 py-2 text-sm font-medium text-ink-300 hover:bg-line/5">
              {t("Cancel")}
            </button>
          </div>
        </form>
      )}

      {reportOpen && createPortal(
        <Suspense fallback={<div className="report-overlay grid place-items-center bg-night-900 text-ink-300">{t("Preparing report…")}</div>}>
          <ReportView result={result} agent={agent} link={shareHref} onClose={() => setReportOpen(false)} />
        </Suspense>,
        document.body,
      )}
    </section>
  );
}
