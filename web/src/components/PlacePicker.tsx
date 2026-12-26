import { Search } from "lucide-react";
import { useId, useState } from "react";
import { matchKey } from "../../../server/arabic/letters";

export const FIELD = "focus-ring h-11 w-full rounded-xl border bg-night-850 px-3 text-base text-ink-100 tabular-nums";

interface Pickable { id: string; name: string; within: string | null }

/** A box to find a place by name and pick it from a list. */
export function PlacePicker<T extends Pickable>({ places, value, label, placeholder, nothing, onPick }: {
  places: T[]; /** Shown while the box isn't being used. */ value: string; label: string; placeholder: string; /** Shown when no name matches. */ nothing: string; onPick: (next: T) => void;
}) {
  const [find, setFind] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const id = useId();
  const key = matchKey(find ?? "");
  const nameKey = (item: T) => matchKey(item.name);
  const found = find === null ? [] : (key ? places.filter((item) => matchKey([item.name, item.within, item.id.replace(/^\w+:|-/g, " ")].filter(Boolean).join(" ")).includes(key))
    .sort((a, b) => Number(nameKey(b).startsWith(key)) - Number(nameKey(a).startsWith(key))) : places).slice(0, 8);
  const pick = (next: T) => { onPick(next); setFind(null); setActive(0); };
  return (
    <div className="relative">
      <label htmlFor={id} className="text-xs font-medium text-ink-400">{label}</label>
      <div className="relative mt-1">
        <Search className="pointer-events-none absolute start-3 top-3.5 size-4 text-ink-500" aria-hidden />
        <input id={id} type="text" role="combobox" autoComplete="off" aria-expanded={find !== null} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={found[active] ? `${id}-${active}` : undefined}
          value={find ?? value} placeholder={placeholder}
          onFocus={(event) => { setFind(""); event.target.select(); }}
          onChange={(event) => { setFind(event.target.value); setActive(0); }}
          onBlur={() => setFind(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setActive((at) => Math.max(0, Math.min(found.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))); }
            else if (event.key === "Enter" && found[active]) { event.preventDefault(); pick(found[active]!); event.currentTarget.blur(); }
            else if (event.key === "Escape") event.currentTarget.blur();
          }}
          className={`${FIELD} border-line/10 ps-9`} />
      </div>
      {find !== null && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-line/10 bg-night-850 py-1 shadow-xl">
          {found.map((item, index) => (
            // Before the box loses focus, or the list would close first.
            <li key={item.id} id={`${id}-${index}`} role="option" aria-selected={index === active} onMouseDown={(event) => { event.preventDefault(); pick(item); (document.activeElement as HTMLElement | null)?.blur(); }} onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-3 py-2 text-sm ${index === active ? "bg-gulf-400/10 text-gulf-300" : "text-ink-200"}`}><bdi>{item.name}</bdi>{item.within && <span className="text-xs text-ink-500"> · <bdi>{item.within}</bdi></span>}</li>
          ))}
          {found.length === 0 && <li className="px-3 py-2 text-sm text-ink-400">{nothing}</li>}
        </ul>
      )}
    </div>
  );
}
