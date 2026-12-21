export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const;

export function dateAfterDays(days: number, from = Date.now()) {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function reviewSeries(start = Date.now()) {
  return REVIEW_INTERVALS.map(days => dateAfterDays(days, start));
}
