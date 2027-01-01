/** One choice out of a few, all in view. */
export function ChoiceButtons<T extends string>({ label, options, value, onChange }: { label: string; options: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-400" aria-hidden>{label}</p>
      <div role="group" aria-label={label} className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <button key={option.key} type="button" aria-pressed={option.key === value} onClick={() => onChange(option.key)}
            className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm transition ${option.key === value ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40 hover:text-gulf-300"}`}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
