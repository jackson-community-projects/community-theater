import * as Sentry from "@sentry/nextjs";
import { initializeMonitoring } from "@/lib/monitoring";

export function register() {
  initializeMonitoring();
}

export const onRequestError = Sentry.captureRequestError;
