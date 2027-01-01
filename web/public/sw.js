/* ShikharSetu minimal push-only service worker (no offline HTML caching). */

function resolveSafeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "/jobs";
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "https:" &&
      parsed.origin === self.location.origin
    ) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {
    // Fall back safely
  }
  return "/jobs";
}

self.addEventListener("push", (event) => {
  let payload = {
    title: "ShikharSetu Job Alert",
    body: "New Uttarakhand govt job update available.",
    url: "/jobs",
    tag: "shikharsetu-job-alert",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
          body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
          url: resolveSafeUrl(parsed.url),
          tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text.slice(0, 240);
      } catch {
        // Use defaults
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      renotify: false,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = resolveSafeUrl(event.notification?.data?.url);
  const fullTarget = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url === fullTarget && "focus" in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
