export interface DialColors { usual: string; outside: string; needle: string }

const CENTRE = 100;
const RADIUS = 84;
/** A point on the half circle. 0 is the left end, 100 the right. */
const point = (percent: number, radius: number): [number, number] => {
  const angle = Math.PI * (1 - percent / 100);
  return [CENTRE + radius * Math.cos(angle), CENTRE - radius * Math.sin(angle)];
};
const arc = (from: number, to: number): string => {
  const [x1, y1] = point(from, RADIUS);
  const [x2, y2] = point(to, RADIUS);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${RADIUS} ${RADIUS} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/** Share of similar sales below a price. The coloured part is the middle half of sales. */
export function PriceDial({ percent, label, colors, width = "100%" }: { percent: number; label: string; colors: DialColors; width?: number | string }) {
  const [x, y] = point(percent, 66);
  return (
    <svg width={width} viewBox="0 0 200 110" role="img" aria-label={label} style={{ display: "block" }}>
      {[[0, 24.2, colors.outside], [25.8, 74.2, colors.usual], [75.8, 100, colors.outside]].map(([from, to, color]) => (
        <path key={from} d={arc(from as number, to as number)} fill="none" stroke={color as string} strokeWidth="14" />
      ))}
      <line x1={CENTRE} y1={CENTRE} x2={x} y2={y} stroke={colors.needle} strokeWidth="4" strokeLinecap="round" />
      <circle cx={CENTRE} cy={CENTRE} r="7" fill={colors.needle} />
    </svg>
  );
}
