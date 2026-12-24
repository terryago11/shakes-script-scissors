/** Running time for people: "45 min", "2h 5m", "3h", "<1 min". Rounds first, so it never says "2h 60m". */
export function formatMinutes(minutes: number, unit: " min" | "m" = " min"): string {
  const total = Math.round(minutes);
  if (total === 0 && minutes > 0.01) return `<1${unit}`; // not nothing, and sums of fractions are seldom exactly 0
  if (total < 60) return `${total}${unit}`;
  return total % 60 > 0 ? `${Math.floor(total / 60)}h ${total % 60}m` : `${total / 60}h`;
}

/** Minutes the director added for a song, a dance or a pause: "+2m", "+0.5m". */
export function formatAddedMinutes(minutes: number): string {
  return `+${minutes % 1 === 0 ? minutes : minutes.toFixed(1)}m`;
}

/** A short time for tables: "45s", "2m 5s", "3m", "0s". */
export function formatMinutesSeconds(minutes: number): string {
  const total = Math.round(minutes * 60);
  if (total <= 0) return "0s";
  const [m, s] = [Math.floor(total / 60), total % 60];
  return [m > 0 && `${m}m`, s > 0 && `${s}s`].filter(Boolean).join(" ");
}
