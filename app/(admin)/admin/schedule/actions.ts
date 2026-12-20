"use server";

import { requireStaffAdmin } from "@/lib/auth/server";

import { recordStaff } from "@/lib/monitoring";
import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createBookingInAmplify,
  deleteBookingInAmplify,
  getBookingFromAmplify,
  updateBookingInAmplify,
} from "@/lib/amplify/server";
import { createAdminNoticeHref } from "@/lib/admin/notice";
import { parseBookingFormData, type BookingFormError } from "@/lib/admin/booking-form";

function toSlugPart(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function revalidateBookingPaths(params: {
  bookingId?: string;
  movieId?: string;
  theaterSlug?: string;
}) {
  revalidatePath("/admin");
  revalidatePath("/admin/schedule");
  revalidatePath("/admin/schedule/new");
  revalidatePath("/admin/movies");
  revalidatePath("/showtimes");
  revalidatePath("/");

  if (params.bookingId) {
    revalidatePath(`/admin/schedule/${params.bookingId}`);
  }

  if (params.movieId) {
    revalidatePath(`/admin/movies/${params.movieId}`);
  }

  if (params.theaterSlug) {
    revalidatePath(`/theaters/${params.theaterSlug}`);
  }
}

export async function createBookingAction(
  _previousState: BookingFormError | null,
  formData: FormData
) {
  await requireStaffAdmin();
  const booking = parseBookingFormData(formData);
  if ("error" in booking) return booking;

  const {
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
  } = booking;

  const slugBase = [movieSlug, theaterSlug || theaterId, runStartsOn]
    .map(toSlugPart)
    .filter(Boolean)
    .join("-");

  const result = await createBookingInAmplify({
    slug: `${slugBase}-${randomUUID().slice(0, 8)}`,
    theaterId,
    movieId,
    screenId,
    screenName,
    status: effectiveStatus,
    runStartsOn,
    runEndsOn,
    ticketPrice: ticketPrice || undefined,
    badge: badge || undefined,
    showtimes,
    exceptions: exceptions.length ? exceptions : undefined,
    note: note || undefined,
    publishedAt:
      effectiveStatus === "published" ? new Date().toISOString() : undefined,
    expiresAtEpoch:
      effectiveStatus === "published"
        ? Math.floor(new Date(`${runEndsOn}T23:59:59Z`).getTime() / 1000)
        : undefined,
  });

  if (result.errors?.length) {
    recordStaff("booking", "failure");
    throw new Error(
      `Unable to create booking: ${result.errors
        .map((error) => error.message)
        .join("; ")}`
    );
  }

  if (!result.data) {
    throw new Error("The booking could not be created.");
  }

  revalidateBookingPaths({
    bookingId: result.data.id,
    movieId,
    theaterSlug,
  });

  recordStaff("booking", "success");
  redirect(
    createAdminNoticeHref(`/admin/schedule/${result.data.id}`, {
      type: "success",
      message: "Booking created successfully.",
    })
  );
}

export async function updateBookingAction(
  bookingId: string,
  _previousState: BookingFormError | null,
  formData: FormData
) {
  await requireStaffAdmin();
  if (!bookingId) {
    throw new Error("Missing booking id.");
  }

  const booking = parseBookingFormData(formData);
  if ("error" in booking) return booking;

  const existingBooking = await getBookingFromAmplify(bookingId);

  if (existingBooking.errors?.length) {
    throw new Error(
      `Unable to load the existing booking: ${existingBooking.errors
        .map((error) => error.message)
        .join("; ")}`
    );
  }

  if (!existingBooking.data) {
    throw new Error("The booking could not be found.");
  }

  const {
    badge,
    effectiveStatus,
    exceptions,
    movieId,
    note,
    runEndsOn,
    runStartsOn,
    screenId,
    screenName,
    showtimes,
    theaterId,
    theaterSlug,
    ticketPrice,
  } = booking;

  const result = await updateBookingInAmplify({
    id: bookingId,
    theaterId,
    movieId,
    screenId,
    screenName,
    status: effectiveStatus,
    runStartsOn,
    runEndsOn,
    ticketPrice: ticketPrice || null,
    badge: badge || null,
    showtimes,
    exceptions: exceptions.length ? exceptions : null,
    note: note || null,
    publishedAt:
      effectiveStatus === "published" ? new Date().toISOString() : null,
    expiresAtEpoch:
      effectiveStatus === "published"
        ? Math.floor(new Date(`${runEndsOn}T23:59:59Z`).getTime() / 1000)
        : null,
  });

  if (result.errors?.length) {
    recordStaff("booking", "failure");
    throw new Error(
      `Unable to update booking: ${result.errors
        .map((error) => error.message)
        .join("; ")}`
    );
  }

  revalidateBookingPaths({
    bookingId,
    movieId,
    theaterSlug,
  });

  recordStaff("booking", "success");
  redirect(
    createAdminNoticeHref(`/admin/schedule/${bookingId}`, {
      type: "success",
      message: "Booking saved successfully.",
    })
  );
}

export async function deleteBookingAction(formData: FormData) {
  await requireStaffAdmin();
  const bookingId = String(formData.get("id") ?? "").trim();

  if (!bookingId) {
    throw new Error("Missing booking id.");
  }

  const existingBooking = await getBookingFromAmplify(bookingId);

  if (existingBooking.errors?.length) {
    throw new Error(
      `Unable to load the existing booking: ${existingBooking.errors
        .map((error) => error.message)
        .join("; ")}`
    );
  }

  if (!existingBooking.data) {
    throw new Error("The booking could not be found.");
  }

  const result = await deleteBookingInAmplify(bookingId);

  if (result.errors?.length) {
    recordStaff("booking", "failure");
    throw new Error(
      `Unable to delete booking: ${result.errors
        .map((error) => error.message)
        .join("; ")}`
    );
  }

  revalidateBookingPaths({
    bookingId,
    movieId: existingBooking.data.movieId,
  });

  recordStaff("booking", "success");
  redirect(
    createAdminNoticeHref("/admin/schedule", {
      type: "success",
      message: "Booking deleted successfully.",
    })
  );
}
