import { beforeEach, expect, it, vi } from "vitest";

import {
  createBookingAction,
  updateBookingAction,
} from "@/app/(admin)/admin/schedule/actions";
import { requireStaffAdmin } from "@/lib/auth/server";
import {
  createBookingInAmplify,
  getBookingFromAmplify,
  updateBookingInAmplify,
} from "@/lib/amplify/server";

vi.mock("@/lib/auth/server", () => ({ requireStaffAdmin: vi.fn() }));
vi.mock("@/lib/amplify/server", () => ({
  createBookingInAmplify: vi.fn().mockResolvedValue({ data: { id: "new-booking" } }),
  getBookingFromAmplify: vi.fn().mockResolvedValue({ data: { id: "booking" } }),
  updateBookingInAmplify: vi.fn().mockResolvedValue({ data: { id: "booking" } }),
}));
vi.mock("@/lib/monitoring", () => ({ recordStaff: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

function bookingForm() {
  const data = new FormData();
  for (const [name, value] of Object.entries({
    theaterId: "theater",
    screenId: "screen",
    screenName: "Main",
    movieId: "movie",
    movieSlug: "matinee",
    status: "draft",
    runStartsOn: "2027-01-08",
    runEndsOn: "2027-01-10",
  })) {
    data.set(name, value);
  }
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
});

it.each(["", "  , ,  "])("rejects empty showtimes (%j) without writing", async (times) => {
  const form = bookingForm();
  form.set("showtime-Friday", times);
  const expected = { error: expect.stringContaining("Add at least one showtime") };
  await expect(createBookingAction(null, form)).resolves.toMatchObject(expected);
  await expect(updateBookingAction("booking", null, form)).resolves.toMatchObject(expected);
  expect(requireStaffAdmin).toHaveBeenCalledTimes(2);
  expect(createBookingInAmplify).not.toHaveBeenCalled();
  expect(updateBookingInAmplify).not.toHaveBeenCalled();
  expect(getBookingFromAmplify).not.toHaveBeenCalled();
});

it.each(["theaterId", "screenId", "movieId", "runStartsOn", "runEndsOn", "status"])(
  "returns a field error for missing %s instead of throwing",
  async (field) => {
    const form = bookingForm();
    form.delete(field);
    await expect(createBookingAction(null, form)).resolves.toMatchObject({
      field,
      error: expect.any(String),
    });
    expect(createBookingInAmplify).not.toHaveBeenCalled();
  }
);

it("guides staff to a day within the run if their only time falls outside it", async () => {
  const form = bookingForm();
  form.set("showtime-Monday", "7:00 PM");
  const expected = {
    field: "showtime-Friday",
    error: "Add at least one showtime on Friday, Saturday, or Sunday.",
  };
  await expect(createBookingAction(null, form)).resolves.toEqual(expected);
  await expect(updateBookingAction("booking", null, form)).resolves.toEqual(expected);
  expect(createBookingInAmplify).not.toHaveBeenCalled();
  expect(updateBookingInAmplify).not.toHaveBeenCalled();
});

it.each(["2027-01-07", "2027-02-30"])("rejects an invalid run end date of %s", async (end) => {
  const form = bookingForm();
  form.set("runEndsOn", end);
  form.set("showtime-Friday", "7:00 PM");
  await expect(createBookingAction(null, form)).resolves.toMatchObject({ field: "runEndsOn" });
  expect(createBookingInAmplify).not.toHaveBeenCalled();
});

it("accepts a corrected submission and keeps multiple showtimes on a single day", async () => {
  const form = bookingForm();
  form.set("runEndsOn", "2027-01-08");
  const error = await createBookingAction(null, form);
  form.set("showtime-Friday", " 2:00 PM, , 7:00 PM ");
  await expect(createBookingAction(error, form)).rejects.toMatchObject({
    digest: expect.stringContaining("/admin/schedule/new-booking?"),
  });
  expect(createBookingInAmplify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    showtimes: [{ day: "Friday", times: ["2:00 PM", "7:00 PM"] }],
  }));
});

it("saves an edit once after the showtime is restored", async () => {
  const form = bookingForm();
  const error = await updateBookingAction("booking", null, form);
  form.set("showtime-Sunday", "2:00 PM");
  await expect(updateBookingAction("booking", error, form)).rejects.toMatchObject({
    digest: expect.stringContaining("/admin/schedule/booking?"),
  });
  expect(updateBookingInAmplify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    id: "booking",
    showtimes: [{ day: "Sunday", times: ["2:00 PM"] }],
  }));
});
