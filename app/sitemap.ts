import type { MetadataRoute } from "next";

import { getBaseUrl, getMovies, getTheaters } from "@/lib/seo";

// A build worker has no live catalog session. Resolve the public snapshot at request time.
export const dynamic = "force-dynamic";

function toAbsoluteUrl(pathname: string) {
  return `${getBaseUrl()}${pathname}`;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [movies, theaters] = await Promise.all([getMovies(), getTheaters()]);

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: toAbsoluteUrl("/"),
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: toAbsoluteUrl("/about"),
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: toAbsoluteUrl("/events"),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: toAbsoluteUrl("/showtimes"),
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
  ];

  const movieRoutes: MetadataRoute.Sitemap = movies.map((movie) => ({
    url: toAbsoluteUrl(`/movie/${encodeURIComponent(movie.slug)}`),
    lastModified: movie.updatedAt ?? new Date(),
    changeFrequency: "daily",
    priority: 0.8,
  }));

  const theaterRoutes: MetadataRoute.Sitemap = theaters.map((theater) => ({
    url: toAbsoluteUrl(`/theaters/${encodeURIComponent(theater.slug)}`),
    lastModified: theater.updatedAt ?? new Date(),
    changeFrequency: "daily",
    priority: 0.8,
  }));

  return [...staticRoutes, ...movieRoutes, ...theaterRoutes];
}
