/**
 * Calendar-owned Drizzle schema projection.
 *
 * The projection is intentionally empty during the runtime lifecycle admission
 * package. Calendar table ownership moves here only in a separately accepted
 * source migration package; the root aggregate schema remains transitional.
 */
export const calendarSchema = {} as const;
