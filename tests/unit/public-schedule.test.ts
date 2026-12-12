import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as site from "@/lib/data";

const api = vi.hoisted(() => ({
  listPublicMoviesFromAmplify: vi.fn(),
  listPublicBookingsFromAmplify: vi.fn(),
  listPublicEventsFromAmplify: vi.fn(),
  listPublicTheatersFromAmplify: vi.fn(),
  listPublicScreensFromAmplify: vi.fn(),
  listPublicVenueItemsFromAmplify: vi.fn(),
  listPublicVenueItemAvailabilityFromAmplify: vi.fn(),
  resolvePublicStorageUrl: vi.fn(),
}));
vi.mock("@/lib/amplify/public-server", () => api);

const tmdb = vi.hoisted(() => ({
  getTmdbTrailerYouTubeId: vi.fn(),
  getTmdbCredits: vi.fn(),
  getTmdbMovieDetails: vi.fn(),
}));
vi.mock("@/lib/data/tmdb", () => tmdb);

const theater = {
  id: "jackson",
  name: "Jackson Theater",
  slug: "jackson-theater",
  sortOrder: 1,
};
const screen = {
  id: "main",
  theaterId: theater.id,
  name: "Main",
  capacity: 120,
  features: ["3D", null],
  projection: "Digital",
  soundFormat: "Stereo",
  status: "active",
  sortOrder: 1,
};
const movie = {
  id: "m",
  title: "Opening Night",
  slug: "opening-night",
  status: "nowPlaying",
};
const booking = {
  id: "b",
  movieId: movie.id,
  theaterId: theater.id,
  screenId: screen.id,
  runStartsOn: "2026-05-08",
  runEndsOn: "2026-05-10",
  status: "published",
  ticketPrice: "$6",
  showtimes: [null, { day: "Friday", times: ["7 PM", null, ""] }],
  exceptions: [null, { date: "2026-05-09", label: "Private event" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-05-08T12:00:00Z"));
  api.listPublicTheatersFromAmplify.mockResolvedValue({ data: [theater] });
  api.listPublicScreensFromAmplify.mockResolvedValue({ data: [screen] });
  api.listPublicMoviesFromAmplify.mockResolvedValue({ data: [movie] });
  api.listPublicBookingsFromAmplify.mockResolvedValue({ data: [booking] });
  api.listPublicVenueItemsFromAmplify.mockResolvedValue({ data: [] });
  api.listPublicVenueItemAvailabilityFromAmplify.mockResolvedValue({
    data: [],
  });
  api.resolvePublicStorageUrl.mockResolvedValue(null);
});

afterEach(() => vi.useRealTimers());

describe("public showtimes", () => {
  it("shows only published runs, with matching theater, screen, price and valid times", async () => {
    api.listPublicBookingsFromAmplify.mockResolvedValue({
      data: [
        booking,
        { ...booking, id: "draft", status: "draft" },
        { ...booking, id: "orphan", movieId: "removed" },
      ],
    });
    const times = [{ day: "Friday", dayShort: "Fri", time: "7 PM" }];
    expect(await site.getMovieShowtimes(movie.slug)).toMatchObject([
      {
        bookingId: "b",
        theaterSlug: theater.slug,
        theaterName: theater.name,
        screenName: "Main",
        times,
        price: "$6",
      },
    ]);
    expect(await site.getTheatersWithBookings()).toMatchObject([
      {
        id: theater.id,
        bookings: [{ title: movie.title, screenName: "Main", times }],
      },
    ]);
    expect(await site.getTheaterWithShowtimes(theater.slug)).toMatchObject({
      currentBookings: [{ bookingId: "b", times, isNew: false }],
    });
    expect(await site.getBooking("b")).toMatchObject({
      exceptions: [booking.exceptions[1]],
    });
    expect(await site.getBooking("orphan")).toBeNull();
  });

  it("includes both run boundaries and drops expired showings", async () => {
    expect(await site.getNowPlayingMovies()).toMatchObject([
      { slug: movie.slug },
    ]);
    vi.setSystemTime(new Date("2026-05-10T12:00:00Z"));
    expect(await site.getNowPlayingMovies()).toHaveLength(1);
    vi.setSystemTime(new Date("2026-05-11T12:00:00Z"));
    expect(await site.getNowPlayingMovies()).toEqual([]);
  });

  it("keeps bookings readable when venues or screens are missing", async () => {
    api.listPublicScreensFromAmplify.mockResolvedValue({ data: [] });
    expect(
      (await site.getTheaterWithShowtimes("jackson"))?.currentBookings[0]
        .screenName,
    ).toBe("main");
    expect(
      (await site.getTheatersWithBookings())[0].bookings[0].screenName,
    ).toBe("main");
    api.listPublicTheatersFromAmplify.mockResolvedValue({ data: [] });
    expect(await site.getMovieShowtimes(movie.slug)).toMatchObject([
      {
        theaterName: "jackson",
        theaterSlug: "jackson",
        screenName: "main",
      },
    ]);
    expect(await site.getTheaterWithShowtimes("missing")).toBeNull();
  });

  it("orders theaters and screens and totals the seats for each venue", async () => {
    api.listPublicTheatersFromAmplify.mockResolvedValue({
      data: [
        { id: "late", name: "Late", slug: "late" },
        theater,
        { id: "first", name: "Arcade", slug: "arcade", sortOrder: 1 },
      ],
    });
    api.listPublicScreensFromAmplify.mockImplementation(async (id: string) => ({
      data:
        id === theater.id
          ? [{ ...screen, id: "annex", sortOrder: 2 }, screen]
          : [{ ...screen, id, theaterId: id, status: "inactive" }],
    }));
    expect(await site.getTheaterSlugs()).toEqual([
      "arcade",
      theater.slug,
      "late",
    ]);
    expect((await site.getTheater(theater.name))?.specs).toContainEqual({
      label: "Seating",
      value: "240 Seats Total · Main",
    });
    expect(
      (await site.getScreensForTheater("jackson")).map((s) => s.id),
    ).toEqual(["main", "annex"]);
    expect((await site.getScreen("main"))?.features).toEqual(["3D"]);
    expect(await site.getScreen("missing")).toBeNull();
  });
});

describe("concession availability", () => {
  it("applies theater overrides and variation pricing, hiding unavailable items", async () => {
    const items = [
      {
        id: "1",
        name: "Popcorn",
        category: "Food",
        isActive: true,
        basePrice: 5,
        variations: [{ priceDelta: 2 }],
      },
      {
        id: "2",
        name: "Water",
        category: "Drink",
        isActive: true,
        basePrice: 2,
      },
      {
        id: "3",
        name: "Candy",
        category: "Food",
        isActive: true,
        basePrice: 3,
        variations: [null, {}],
      },
      { id: "4", name: "Retired", category: "Food", isActive: false },
      { id: "5", name: "Sold out", category: "Food", isActive: true },
    ];
    api.listPublicVenueItemsFromAmplify.mockResolvedValue({ data: items });
    api.listPublicVenueItemAvailabilityFromAmplify.mockResolvedValue({
      data: items.map(({ id }) => ({
        theaterId: theater.id,
        itemId: id,
        isAvailable: id !== "5",
        priceOverride: id === "1" ? 4.5 : null,
      })),
    });
    expect(
      (await site.getTheaterWithShowtimes(theater.id))?.concessions,
    ).toMatchObject([
      { name: "Water", price: "$2" },
      { name: "Candy", price: "$3" },
      { name: "Popcorn", price: "From $4.50" },
    ]);
  });

  it("uses the local menu when the catalog model is unavailable", async () => {
    api.listPublicVenueItemsFromAmplify.mockRejectedValue(
      new Error("Amplify VenueItem model is unavailable"),
    );
    expect(
      (await site.getTheaterWithShowtimes(theater.id))?.concessions[0].name,
    ).toBe("Real Butter Popcorn");
  });
});

describe("public movie details", () => {
  it("supports manual entries and unknown slugs without TMDB calls", async () => {
    expect(await site.getMovieSlugs()).toEqual([movie.slug]);
    expect(await site.getMovieDetail(movie.slug)).toMatchObject({
      title: movie.title,
      originalLanguage: "English",
    });
    expect(await site.getMovieDetail("missing")).toBeNull();
    expect(await site.getMovie("missing")).toBeNull();
    expect(tmdb.getTmdbMovieDetails).not.toHaveBeenCalled();
  });

  it("uses TMDB credits and preserves the stored trailer", async () => {
    api.listPublicMoviesFromAmplify.mockResolvedValue({
      data: [
        {
          ...movie,
          tmdbId: 123,
          cast: [null, "Original"],
          productionCompanies: [null, "Studio"],
          trailerYouTubeId: "saved",
        },
      ],
    });
    tmdb.getTmdbCredits.mockResolvedValue({
      cast: ["New"],
      director: "Director",
    });
    tmdb.getTmdbMovieDetails.mockResolvedValue({
      runtime: "90m",
      title: "Updated",
    });
    expect(await site.getMovieDetail(movie.slug)).toMatchObject({
      title: "Updated",
      cast: ["New"],
      director: "Director",
      runtime: "90m",
      trailerYouTubeId: "saved",
      productionCompanies: ["Studio"],
    });
    expect(tmdb.getTmdbTrailerYouTubeId).not.toHaveBeenCalled();
  });
});

describe("public data failures", () => {
  const readTheater = () => site.getTheaterWithShowtimes("jackson");

  it.each([
    ["theaters", api.listPublicTheatersFromAmplify, site.getTheaters],
    ["screens", api.listPublicScreensFromAmplify, site.getScreens],
    ["movies", api.listPublicMoviesFromAmplify, site.getMovies],
    ["movies for bookings", api.listPublicMoviesFromAmplify, site.getBookings],
    ["bookings", api.listPublicBookingsFromAmplify, site.getBookings],
    ["events", api.listPublicEventsFromAmplify, site.getEvents],
    ["venue items", api.listPublicVenueItemsFromAmplify, readTheater],
    ["venue item availability", api.listPublicVenueItemAvailabilityFromAmplify, readTheater],
  ] as const)("reports %s failures with context", async (label, source, read) => {
    source.mockResolvedValue({ data: [], errors: [{ message: "offline" }] });
    await expect(read()).rejects.toThrow(
      `Unable to load public ${label} from Amplify: offline`,
    );
  });
});
