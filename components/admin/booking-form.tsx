"use client";

import { useActionState, useMemo, useState, type SubmitEvent } from "react";

import type { AdminBooking, AdminMovie, AdminScreen, AdminTheater } from "@/lib/admin";
import { bookingDays, parseBookingFormData, type BookingFormError } from "@/lib/admin/booking-form";
import { AdminSectionCard } from "@/components/admin/section-card";
import { useHydratedFlag } from "@/components/admin/use-hydrated-flag";
import {
  AdminCheckbox,
  AdminConfirmDelete,
  AdminField,
  AdminFieldGrid,
  AdminInput,
  AdminMockForm,
  AdminSelect,
  AdminTextarea,
} from "@/components/admin/admin-form";
import { Button } from "@/components/ui/button";
import { AdminSubmitButton } from "@/components/admin/admin-submit-button";

function formatDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getDefaultRunWindow(today = new Date()) {
  const baseDate = new Date(today);
  baseDate.setHours(12, 0, 0, 0);

  const dayOfWeek = baseDate.getDay();
  const daysUntilFriday = (5 - dayOfWeek + 7) % 7;
  const daysSinceFriday = (dayOfWeek - 5 + 7) % 7;
  const startOffset =
    dayOfWeek >= 5 ? -daysSinceFriday : daysUntilFriday;

  const runStartsOn = new Date(baseDate);
  runStartsOn.setDate(baseDate.getDate() + startOffset);

  const runEndsOn = new Date(runStartsOn);
  runEndsOn.setDate(runStartsOn.getDate() + 2);

  return {
    runStartsOn: formatDateInputValue(runStartsOn),
    runEndsOn: formatDateInputValue(runEndsOn),
  };
}

export function AdminBookingForm({
  theaters,
  screens,
  movies,
  booking,
  action,
  deleteAction,
  defaultMovieId,
}: {
  theaters: AdminTheater[];
  screens: AdminScreen[];
  movies: AdminMovie[];
  booking?: AdminBooking | null;
  action?: (previous: BookingFormError | null, formData: FormData) => Promise<BookingFormError>;
  deleteAction?: (formData: FormData) => void | Promise<void>;
  defaultMovieId?: string;
}) {
  const initialTheaterId = booking?.theaterId ?? theaters[0]?.id ?? "";
  const [theaterId, setTheaterId] = useState(initialTheaterId);
  const screensForTheater = useMemo(
    () => screens.filter((screen) => screen.theaterId === theaterId),
    [screens, theaterId]
  );
  const [screenId, setScreenId] = useState(booking?.screenId ?? "");
  const effectiveScreenId =
    screensForTheater.length === 1
      ? screensForTheater[0].id
      : screensForTheater.some((screen) => screen.id === screenId)
        ? screenId
        : (screensForTheater[0]?.id ?? "");
  const selectedScreen =
    screensForTheater.find((screen) => screen.id === effectiveScreenId) ?? null;
  const selectedTheater = theaters.find((theater) => theater.id === theaterId) ?? null;
  const initialMovieId =
    booking
      ? movies.find((movie) => movie.slug === booking.movieSlug)?.id ?? movies[0]?.id ?? ""
      : defaultMovieId && movies.some((movie) => movie.id === defaultMovieId)
        ? defaultMovieId
        : movies[0]?.id ?? "";
  const [selectedMovieId, setSelectedMovieId] = useState(initialMovieId);
  const isHydrated = useHydratedFlag();
  const defaultRunWindow = useMemo(() => getDefaultRunWindow(), []);
  const [serverError, submit] = useActionState<BookingFormError | null, FormData>(
    action ?? (() => null),
    null
  );
  const [clientError, setClientError] = useState<BookingFormError | null>(null);
  const problem = clientError ?? serverError;
  const missingShowtimes = problem?.field.startsWith("showtime-");

  function errorProps(field: BookingFormError["field"]) {
    return problem?.field === field
      ? { "aria-invalid": true, "aria-describedby": "booking-error" } as const
      : {};
  }

  function validateBeforeSubmit(event: SubmitEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const result = parseBookingFormData(new FormData(form));
    if ("error" in result) {
      // Keep the uncontrolled fields intact instead of letting React reset the form.
      event.preventDefault();
      setClientError(result);
      const input = form.elements.namedItem(result.field);
      if (input instanceof HTMLElement) input.focus();
    } else {
      setClientError(null);
    }
  }

  const warning = problem && (
    <p id="booking-error" role="alert" className="mb-4 text-sm font-medium text-destructive">
      {problem.error}
    </p>
  );

  const formSections = (
    <>
      <input type="hidden" name="theaterSlug" value={selectedTheater?.slug ?? ""} />
      <input type="hidden" name="screenName" value={selectedScreen?.name ?? ""} />
      <input
        type="hidden"
        name="movieSlug"
        value={movies.find((movie) => movie.id === selectedMovieId)?.slug ?? ""}
      />
      {booking ? <input type="hidden" name="id" value={booking.id} /> : null}

      <AdminSectionCard
        title="Run Details"
        description="Define the theater, screen, movie, and window for this booking."
      >
        {!missingShowtimes && warning}
        <AdminFieldGrid>
          <AdminField label="Theater">
            <AdminSelect
              name="theaterId"
              {...errorProps("theaterId")}
              value={theaterId}
              onChange={(event) => {
                const nextTheaterId = event.target.value;
                const nextScreens = screens.filter(
                  (screen) => screen.theaterId === nextTheaterId
                );
                setTheaterId(nextTheaterId);
                setScreenId(
                  nextScreens.length === 1
                    ? nextScreens[0].id
                    : (nextScreens[0]?.id ?? "")
                );
              }}
            >
              {theaters.map((theater) => (
                <option key={theater.id} value={theater.id}>
                  {theater.name}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
          <AdminField
            label="Screen"
            description={
              screensForTheater.length === 1
                ? "Auto-selected because this theater currently has one active scheduling target."
                : undefined
            }
          >
            <AdminSelect
              name="screenId"
              {...errorProps("screenId")}
              value={effectiveScreenId}
              onChange={(event) => setScreenId(event.target.value)}
            >
              {screensForTheater.map((screen) => (
                <option key={screen.id} value={screen.id}>
                  {screen.name}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
          <AdminField label="Movie">
            <AdminSelect
              name="movieId"
              {...errorProps("movieId")}
              value={selectedMovieId}
              onChange={(event) => setSelectedMovieId(event.target.value)}
            >
              {movies.map((movie) => (
                <option key={movie.id} value={movie.id}>
                  {movie.title}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
          <AdminField label="Status">
            <AdminSelect name="status" {...errorProps("status")} defaultValue={booking?.status ?? "draft"}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </AdminSelect>
          </AdminField>
          <AdminField label="Run Start Date">
            <AdminInput
              name="runStartsOn"
              {...errorProps("runStartsOn")}
              type="date"
              defaultValue={booking?.runStartsOn ?? defaultRunWindow.runStartsOn}
            />
          </AdminField>
          <AdminField label="Run End Date">
            <AdminInput
              name="runEndsOn"
              {...errorProps("runEndsOn")}
              type="date"
              defaultValue={booking?.runEndsOn ?? defaultRunWindow.runEndsOn}
            />
          </AdminField>
          <AdminField label="Ticket Price">
            <AdminInput
              name="ticketPrice"
              defaultValue={booking?.ticketPrice ?? "$8"}
              placeholder="$8"
            />
          </AdminField>
          <AdminField label="Public Badge">
            <AdminInput
              name="badge"
              defaultValue={booking?.badge ?? ""}
              placeholder="Senior Matinee"
            />
          </AdminField>
        </AdminFieldGrid>
      </AdminSectionCard>

      <AdminSectionCard
        title="Recurring Showtimes"
        description="Enter a time for at least one day within the run dates. Separate multiple times with commas."
      >
        {missingShowtimes && warning}
        <div className="grid gap-5 md:grid-cols-2">
          {bookingDays.map((day) => {
            const entry = booking?.showtimes.find((showtime) => showtime.day === day);
            return (
              <label key={day} className="rounded-lg bg-surface-container-high p-4">
                <span className="font-sans text-[10px] uppercase tracking-[0.22em] text-primary">
                  {day}
                </span>
                <AdminInput
                  name={`showtime-${day}`}
                  {...errorProps(`showtime-${day}`)}
                  className="mt-3"
                  defaultValue={entry?.times.join(", ") ?? ""}
                  placeholder="2:00 PM, 7:00 PM"
                />
              </label>
            );
          })}
        </div>
      </AdminSectionCard>

      <AdminSectionCard
        title="Exceptions & Publishing"
        description="Keep unusual dates and rollout notes close to the booking itself."
      >
        <div className="flex flex-col gap-5">
          <AdminField label="Exceptions">
            <AdminTextarea
              name="exceptions"
              defaultValue={
                booking?.exceptions
                  .map((exception) => `${exception.date} — ${exception.label}`)
                  .join("\n") ?? ""
              }
              placeholder="2026-04-12 — Closed Sunday for donor reception"
            />
          </AdminField>
          <AdminField label="Internal Notes">
            <AdminTextarea
              name="note"
              defaultValue={booking?.note ?? ""}
              placeholder="Premium pricing on Friday late show"
            />
          </AdminField>
          <div className="grid gap-3 md:grid-cols-2">
            <AdminCheckbox
              name="featureOnDashboard"
              label="Feature on dashboard"
              defaultChecked
            />
            <AdminCheckbox
              name="publishPublicShowtimes"
              label="Publish public showtimes immediately"
              defaultChecked={booking ? booking.status === "published" : true}
            />
          </div>
        </div>
      </AdminSectionCard>
    </>
  );

  if (!action) {
    return (
      <AdminMockForm
        dataE2EReady={isHydrated ? "true" : undefined}
        submitLabel={booking ? "Save Booking" : "Create Booking Draft"}
        submitDescription="The theater, screen, and schedule details are all ready for review."
      >
        {formSections}
      </AdminMockForm>
    );
  }

  return (
    <div className="flex flex-col gap-8" data-e2e-ready={isHydrated ? "true" : undefined}>
      <form
        action={submit}
        onSubmit={validateBeforeSubmit}
        onChange={(event) => {
          if (!clientError) return;
          const result = parseBookingFormData(new FormData(event.currentTarget));
          if (!("error" in result)) {
            setClientError(null);
          } else if (result.field !== clientError.field || result.error !== clientError.error) {
            setClientError(result);
          }
        }}
        onReset={() => {
          setClientError(null);
          setTheaterId(initialTheaterId);
          setScreenId(booking?.screenId ?? "");
          setSelectedMovieId(initialMovieId);
        }}
        className="flex flex-col gap-8"
      >
        {formSections}
        <div className="flex flex-col gap-4 rounded-lg bg-surface-container-high p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-sans text-sm font-semibold text-foreground">
              Booking workflow
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Creating this booking will persist the schedule and then redirect to its detail page.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button type="reset" variant="outline">
              Reset
            </Button>
            <AdminSubmitButton idleLabel={booking ? "Save Booking" : "Create Booking"} />
          </div>
        </div>
      </form>
      {booking && deleteAction ? (
        <AdminConfirmDelete
          title="Delete this booking"
          description="Deleting this booking removes it from the schedule and public showtimes."
          action={deleteAction}
          itemId={booking.id}
        />
      ) : null}
    </div>
  );
}
