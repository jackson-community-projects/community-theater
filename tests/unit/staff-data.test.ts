import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as staff from "@/lib/amplify/server";

const mocks = vi.hoisted(() => {
  const model = () => ({
    list: vi.fn(), get: vi.fn(), update: vi.fn(), delete: vi.fn(),
  });
  return {
    getStaffSession: vi.fn(),
    runWithAuthServerContext: vi.fn(),
    models: {
      Theater: model(),
      Screen: { ...model(), listScreensByTheater: vi.fn() },
      Movie: model(),
      Booking: model(),
      Event: model(),
    },
  };
});

vi.mock("@/lib/auth/server", () => mocks);
vi.mock("@/lib/amplify/runtime-config", () => ({ amplifyConfig: {} }));
vi.mock("@/lib/amplify/storage", () => ({}));
vi.mock("aws-amplify/data/server", () => ({ generateClient: () => ({ models: mocks.models }) }));
// Exercise the staff session path without reading or writing Playwright's file store.
vi.mock("@/lib/e2e/admin-mock-store", () => ({}));

const context = { request: "staff" };
const auth = { authMode: "userPool" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("E2E_TEST_MODE", "0");
  vi.stubEnv("NEXT_PUBLIC_E2E_TEST_MODE", "0");
  vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");
  mocks.getStaffSession.mockResolvedValue({ isAuthenticated: true, isAdmin: true });
  mocks.runWithAuthServerContext.mockImplementation(operation => operation(context));
});

afterEach(() => vi.unstubAllEnvs());

it("redirects guests before parallel admin page data loaders can start GraphQL", async () => {
  mocks.getStaffSession.mockResolvedValue({ isAuthenticated: false });
  await expect(staff.listTheatersFromAmplify()).rejects.toMatchObject({
    digest: expect.stringContaining("/admin/sign-in"),
  });
  expect(mocks.runWithAuthServerContext).not.toHaveBeenCalled();
});

it("blocks reads and writes for signed-in users without staff access", async () => {
  mocks.getStaffSession.mockResolvedValue({ isAuthenticated: true, isAdmin: false });
  for (const request of [() => staff.listMoviesFromAmplify(), () => staff.deleteBookingInAmplify("b")]) {
    await expect(request()).rejects.toMatchObject({ digest: expect.stringContaining(";403") });
  }
  expect(mocks.runWithAuthServerContext).not.toHaveBeenCalled();
  expect(mocks.models.Booking.delete).not.toHaveBeenCalled();
});

it.each([
  ["Theater", staff.listTheatersFromAmplify, staff.getTheaterFromAmplify],
  ["Screen", staff.listScreensFromAmplify, staff.getScreenFromAmplify],
  ["Movie", staff.listMoviesFromAmplify, staff.getMovieFromAmplify],
  ["Booking", staff.listBookingsFromAmplify, staff.getBookingFromAmplify],
  ["Event", staff.listEventsFromAmplify, staff.getEventFromAmplify],
] as const)("uses the staff session for %s lists and details", async (name, list, get) => {
  const model = mocks.models[name];
  const item = { id: "record" };
  model.list.mockResolvedValue({ data: [item] });
  model.get.mockResolvedValue({ data: item });
  await expect(list()).resolves.toEqual({ data: [item] });
  await expect(get(item.id)).resolves.toEqual({ data: item });
  expect(model.list).toHaveBeenCalledWith(context, expect.objectContaining(auth));
  expect(model.get).toHaveBeenCalledWith(context, item, expect.objectContaining(auth));
});

it("scopes the screen picker to the selected theater", async () => {
  await staff.listScreensFromAmplify("venue");
  expect(mocks.models.Screen.listScreensByTheater).toHaveBeenCalledWith(
    context, { theaterId: "venue" }, auth,
  );
  expect(mocks.models.Screen.list).not.toHaveBeenCalled();
});

it.each([
  ["Movie", staff.updateMovieInAmplify, staff.deleteMovieInAmplify],
  ["Booking", staff.updateBookingInAmplify, staff.deleteBookingInAmplify],
  ["Event", staff.updateEventInAmplify, staff.deleteEventInAmplify],
] as const)("uses the staff identity for %s updates and deletions", async (name, update, remove) => {
  const input = { id: "record", slug: "edited" };
  await update(input);
  await remove(input.id);
  expect(mocks.models[name].update).toHaveBeenCalledWith(context, input, auth);
  expect(mocks.models[name].delete).toHaveBeenCalledWith(context, { id: input.id }, auth);
});
