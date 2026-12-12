"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main>
          <h1>We couldn’t load this page.</h1>
          <p>
            If you just saved a change, check whether it appears before
            submitting again.
          </p>
          {error.digest && <p>Support code: {error.digest}</p>}
          <button onClick={() => window.location.reload()}>Reload page</button>
        </main>
      </body>
    </html>
  );
}
