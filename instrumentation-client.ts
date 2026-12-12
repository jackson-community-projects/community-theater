import * as Sentry from "@sentry/nextjs";
import { initializeMonitoring } from "@/lib/monitoring";

initializeMonitoring();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
