import posthog from "posthog-js";

const posthogToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN || "";
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "";

export function captureEvent(
  eventName: string,
  properties?: Record<string, string | number | boolean>
): void {
  if (
    !posthogToken ||
    !posthogHost ||
    typeof window === "undefined" ||
    window.location.pathname.startsWith("/admin") ||
    !posthog.__loaded
  ) {
    return;
  }
  try {
    posthog.capture(eventName, properties);
  } catch {
    // Analytics should never interrupt user interactions
  }
}

export { posthogHost };
