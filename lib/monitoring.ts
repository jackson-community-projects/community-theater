import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

const stages = [
  "signIn",
  "mfaChallenge",
  "mfaSelection",
  "forgotPasswordRequest",
  "choosePassword",
  "forgotPasswordConfirm",
  "session",
  "attributes",
  "admin",
  "booking",
] as const;

const knownErrors = new Set([
  "NotAuthorizedException",
  "NoValidAuthTokens",
  "UserNotConfirmedException",
  "UserAlreadyAuthenticatedException",
  "UserNotFoundException",
  "TooManyRequestsException",
  "CodeMismatchException",
  "ExpiredCodeException",
  "NetworkError",
  "TimeoutError",
  "TypeError",
  "ChunkLoadError",
  "ReferenceError",
  "SyntaxError",
  "RangeError",
  "SecurityError",
  "QuotaExceededError",
]);

function category(name?: string) {
  return name && knownErrors.has(name) ? name : "Error";
}

// Match the sanitized frame and debug image paths so Sentry can use uploaded maps.
// Never forward the host, query string, local directory or an arbitrary file name.
function bundlePath(file?: string) {
  const clean = file?.split(/[?#]/)[0];
  const chunk = clean?.match(/(?:^|\/)((?:_next\/static|\.next\/server)\/chunks\/(?:[\w()[\]@.-]+\/)*[\w.-]+\.m?js)$/);
  return chunk?.[1] ?? clean?.split("/").pop()?.match(/^[\w.-]+\.m?js$/)?.[0];
}

// Staff links contain invite tokens and email addresses. Keep only diagnostic
// fields, even if an SDK integration adds request data or console breadcrumbs.
export function sanitizeError(
  event: Sentry.ErrorEvent,
  hint: Sentry.EventHint,
): Sentry.ErrorEvent {
  const original = hint.originalException;
  const digest =
    original instanceof Error && "digest" in original ? original.digest : null;
  const path =
    typeof window === "undefined"
      ? event.contexts?.nextjs?.router_path
      : window.location.pathname;
  const area =
    typeof path === "string"
      ? path.match(
          /^\/admin(?:\/(sign-in|schedule|movies|events|account|theaters|concessions))?(?=\/|$)/,
        )
      : null;

  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    environment: event.environment,
    release: event.release,
    level: event.level,
    debug_meta: {
      images: event.debug_meta?.images?.flatMap(image => {
        const file = bundlePath(image.code_file);
        return image.type === "sourcemap" && file && /^[a-f0-9-]{36}$/i.test(image.debug_id)
          ? [{ type: "sourcemap" as const, code_file: file, debug_id: image.debug_id }]
          : [];
      }),
    },
    contexts: {
      browser: event.contexts?.browser,
      os: event.contexts?.os,
      runtime: event.contexts?.runtime,
    },
    tags: {
      area: area ? (area[1] ?? "admin") : "other",
      ...(typeof digest === "string" && /^\d+$/.test(digest) ? { digest } : {}),
    },
    exception: {
      values: event.exception?.values?.map(
        ({ type, value, stacktrace, mechanism }) => ({
          type: category(type),
          value:
            value?.match(
              /^Unable to (?:load|create|update|delete) (?:theaters|screens|movies|bookings|events|booking|movie|event)\b/,
            )?.[0] ?? category(type),
          mechanism: mechanism && {
            type: mechanism.type,
            handled: mechanism.handled,
          },
          stacktrace: stacktrace && {
            frames: stacktrace.frames?.map(
              ({ filename, function: fn, lineno, colno, in_app }) => ({
                filename: bundlePath(filename),
                function: fn,
                lineno,
                colno,
                in_app,
              }),
            ),
          },
        }),
      ),
    },
  };
}

const environment = process.env.NEXT_PUBLIC_STAFF_PREVIEW === "1" ? "gen3-preview" : process.env.NODE_ENV;
const previewRelease = process.env.NEXT_PUBLIC_PREVIEW_RELEASE;

function attributes(data?: Record<string, unknown>) {
  const { stage, outcome, reason } = data ?? {};
  const release = previewRelease ?? data?.["sentry.release"];
  return {
    "sentry.environment": environment,
    ...(typeof release === "string" && /^[a-f0-9]{40}$/i.test(release)
      ? { "sentry.release": release } : {}),
    stage: stages.find((name) => name === stage) ?? "unknown",
    outcome:
      ["success", "failure", "denied", "challenge"].find(
        (name) => name === outcome,
      ) ?? "unknown",
    reason: typeof reason === "string" ? category(reason) : "none",
  };
}

export const options = {
  dsn,
  ...(previewRelease ? { release: previewRelease } : {}),
  environment,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    frameContextLines: 0,
    stackFrameVariables: false,
  },
  maxBreadcrumbs: 0,
  beforeSend: sanitizeError,
  beforeSendLog: (log) =>
    log.message === "Staff operation"
      ? { ...log, attributes: attributes(log.attributes) }
      : null,
  beforeSendMetric: (metric) =>
    metric.name === "theater.staff"
      ? { ...metric, attributes: attributes(metric.attributes) }
      : null,
} satisfies Sentry.NodeOptions;

export function initializeMonitoring() {
  if (!dsn) return;
  try {
    Sentry.init(options);
  } catch {
    console.warn("Sentry initialization failed. Monitoring is unavailable.");
  }
}

export function recordStaff(
  stage: (typeof stages)[number],
  outcome: "success" | "failure" | "denied" | "challenge",
  error?: unknown,
) {
  if (!dsn) return;
  try {
    const data = {
      stage,
      outcome,
      reason: error instanceof Error ? category(error.name) : undefined,
    };
    Sentry.metrics.count("theater.staff", 1, { attributes: data });
    if (outcome === "failure" || outcome === "denied") {
      Sentry.logger.warn("Staff operation", data);
    } else {
      Sentry.logger.info("Staff operation", data);
    }
  } catch {
    // A reporting failure must never interrupt sign-in or a booking write.
  }
}
