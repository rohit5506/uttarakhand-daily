import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN || "";

if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0.1,
    integrations: [Sentry.replayIntegration()],
  });
}

const posthogToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN || "";
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "";

if (
  posthogToken &&
  posthogHost &&
  typeof window !== "undefined" &&
  !window.location.pathname.startsWith("/admin")
) {
  posthog.init(posthogToken, {
    api_host: posthogHost,
    defaults: "2026-08-30",
    person_profiles: "identified_only",
    before_send: (event) => {
      const pathname = String(event?.properties?.$pathname || "");
      const currentUrl = String(event?.properties?.$current_url || "");
      if (pathname.startsWith("/admin") || currentUrl.includes("/admin")) {
        return null;
      }
      return event;
    },
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
