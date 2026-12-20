import type { BookingDay, BookingStatus } from "@/lib/data/types";

export const bookingDays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const satisfies readonly BookingDay[];

function getString(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function getBoolean(formData: FormData, key: string) {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

export type BookingFormError = {
  error: string;
  field: "theaterId" | "screenId" | "movieId" | "status" | "runStartsOn" | "runEndsOn" | `showtime-${BookingDay}`;
};

function invalid(field: BookingFormError["field"], error: string): BookingFormError {
  return { field, error };
}

function isRunDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function daysInRun(start: string, end: string) {
  const days: BookingDay[] = [];
  const cursor = new Date(start);
  const last = new Date(end);
  // Weekly patterns repeat. Use UTC calendar days just like the public schedule.
  while (cursor <= last && days.length < 7) {
    days.push(bookingDays[(cursor.getUTCDay() + 6) % 7]);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function parseBookingFormData(formData: FormData) {
  const theaterId = getString(formData, "theaterId");
  const theaterSlug = getString(formData, "theaterSlug");
  const screenId = getString(formData, "screenId");
  const screenName = getString(formData, "screenName");
  const movieId = getString(formData, "movieId");
  const movieSlug = getString(formData, "movieSlug");
  const status = getString(formData, "status");
  const publishPublicShowtimes = getBoolean(formData, "publishPublicShowtimes");
  const runStartsOn = getString(formData, "runStartsOn");
  const runEndsOn = getString(formData, "runEndsOn");
  const ticketPrice = getString(formData, "ticketPrice");
  const badge = getString(formData, "badge");
  const note = getString(formData, "note");
  const exceptionsInput = getString(formData, "exceptions");

  if (!theaterId) return invalid("theaterId", "Select a theater.");
  if (!screenId || !screenName) return invalid("screenId", "Select a screen for this theater.");
  if (!movieId || !movieSlug) return invalid("movieId", "Select a movie.");

  if (
    status !== "draft" &&
    status !== "published" &&
    status !== "archived"
  ) {
    return invalid("status", "Choose a booking status.");
  }

  const effectiveStatus: BookingStatus =
    status === "archived"
      ? "archived"
      : publishPublicShowtimes
        ? "published"
        : status;

  if (!isRunDate(runStartsOn)) return invalid("runStartsOn", "Enter a valid run start date.");
  if (!isRunDate(runEndsOn)) return invalid("runEndsOn", "Enter a valid run end date.");
  if (runEndsOn < runStartsOn) {
    return invalid("runEndsOn", "Choose an end date on or after the start date.");
  }

  const showtimes = bookingDays.flatMap((day) => {
    const raw = getString(formData, `showtime-${day}`);
    const times = raw
      .split(",")
      .map((time) => time.trim())
      .filter(Boolean);

    return times.length ? [{ day, times }] : [];
  });

  const days = daysInRun(runStartsOn, runEndsOn);
  if (!showtimes.some(({ day }) => days.includes(day))) {
    const when = days.length === 7
      ? "during the run"
      : `on ${new Intl.ListFormat("en-US", { type: "disjunction" }).format(days)}`;
    return invalid(`showtime-${days[0]}`, `Add at least one showtime ${when}.`);
  }

  const exceptions = exceptionsInput
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const [date, ...labelParts] = line.split("—");
      const normalizedDate = date?.trim();
      const label = labelParts.join("—").trim();

      if (!normalizedDate || !label || !/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
        return [];
      }

      return [{ date: normalizedDate, label }];
    });

  return {
    badge,
    effectiveStatus,
    exceptions,
    movieId,
    movieSlug,
    note,
    runEndsOn,
    runStartsOn,
    screenId,
    screenName,
    showtimes,
    theaterId,
    theaterSlug,
    ticketPrice,
  };
}
