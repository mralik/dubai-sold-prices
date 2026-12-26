// A part of the page whose code loads separately, and which draws at once when it's already here.
// React.lazy alone always shows its placeholder first, so a ready-made page would blink.

import { lazy, useState, type ComponentType } from "react";

export function lazyPart<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  let loaded: ComponentType<Props> | null = null;
  const fetchPart = () => load().then((module) => { loaded = module.default; return module; });
  const Later = lazy(fetchPart) as unknown as ComponentType<Props>;
  function Part(props: Props) {
    // Decided once, so the part isn't started again when its code arrives.
    const [Ready] = useState(() => loaded ?? Later);
    return <Ready {...props} />;
  }
  return Object.assign(Part, { preload: async () => { await fetchPart(); } });
}
