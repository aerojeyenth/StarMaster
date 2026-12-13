import { raw } from "hono/html";

/** Escape `livePath` for single-quoted Datastar `@get('…')` expressions in HTML attributes. */
function escapeLivePath(livePath: string): string {
  return livePath.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * `GET /live` on `<body>` as soon as Datastar binds (`data-init`).
 * `pageshow` reconnects after iOS bfcache. `live-connect.js` retries via
 * `star-live-connect` if the first attempt never starts.
 * A second `@get` to the same URL aborts the previous one.
 */
export function liveSseBodyAttrs(livePath: string) {
  const path = escapeLivePath(livePath);
  return raw(`data-signals:star-live-open="false"
  data-init="@get('${path}')"
  data-on:pageshow__window="event.persisted && @get('${path}')"
  data-on:star-live-connect="!starLiveOpen && @get('${path}')"
  data-on:star-live-opened="starLiveOpen = true"`);
}
