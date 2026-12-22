/** Running time for people: "45 min", "2h 5m", "3h". Rounds first, so it never says "2h 60m". */
export function formatMinutes(minutes: number, unit: " min" | "m" = " min"): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total}${unit}`;
  return total % 60 > 0 ? `${Math.floor(total / 60)}h ${total % 60}m` : `${total / 60}h`;
}
