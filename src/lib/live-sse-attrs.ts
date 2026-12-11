import { raw } from "hono/html";

/** Escape `livePath` for single-quoted Datastar `@get('…')` expressions in HTML attributes. */
function escapeLivePath(livePath: string): string {
  return livePath.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * Deferred `GET /live` on `<body>`: after `load` (better CWV), with mobile race fallbacks
 * and a custom event for connect retries from `live-connect.js`.
 */
export function liveSseBodyAttrs(livePath: string) {
  const path = escapeLivePath(livePath);
  return raw(`data-signals:star-live-scheduled="false"
  data-signals:star-live-open="false"
  data-on:load__window__once="@get('${path}'); starLiveScheduled = true"
  data-on:datastar-ready__window__once="!starLiveScheduled && document.readyState === 'complete' && (@get('${path}'), starLiveScheduled = true)"
  data-on:pageshow__window="event.persisted && !starLiveScheduled && (@get('${path}'), starLiveScheduled = true)"
  data-on:star-live-connect="!starLiveOpen && @get('${path}')"
  data-on:star-live-opened="starLiveOpen = true"`);
}