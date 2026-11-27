/**
 * Datastar action plugin: @intl — locale-aware formatting (subset of Datastar Pro).
 * Pass instants from the server as ISO-8601 UTC strings, e.g. new Date('2026-11-27T15:07:00.000Z').
 */
import { action } from "datastar";

const DEFAULT_DATETIME_OPTIONS = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};

const formatterCache = new Map();

function resolveLocale(locale) {
  if (locale === undefined || locale === null || locale === "") {
    return undefined;
  }
  return locale;
}

function cacheKey(type, locale, options) {
  return `${type}\0${locale ?? ""}\0${JSON.stringify(options ?? {})}`;
}

function getDateTimeFormat(locale, options) {
  const key = cacheKey("datetime", locale, options);
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function getNumberFormat(locale, options) {
  const key = cacheKey("number", locale, options);
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function getRelativeTimeFormat(locale, options) {
  const key = cacheKey("relativeTime", locale, options);
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.RelativeTimeFormat(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function getListFormat(locale, options) {
  const key = cacheKey("list", locale, options);
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.ListFormat(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function getDisplayNames(locale, options) {
  const key = cacheKey("displayNames", locale, options);
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DisplayNames(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function getPluralRules(locale, options) {
  const key = cacheKey("pluralRules", locale, options);
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.PluralRules(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function coerceDate(value) {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === "number") {
    return new Date(value);
  }
  return new Date(value);
}

action({
  name: "intl",
  apply(_ctx, type, value, options, locale) {
    const loc = resolveLocale(locale);
    const opts = options ?? {};

    switch (type) {
      case "datetime": {
        const dateOpts =
          opts && Object.keys(opts).length > 0 ? opts : DEFAULT_DATETIME_OPTIONS;
        const date = coerceDate(value);
        if (Number.isNaN(date.getTime())) {
          return String(value);
        }
        return getDateTimeFormat(loc, dateOpts).format(date);
      }
      case "number": {
        const num = typeof value === "number" ? value : Number(value);
        if (Number.isNaN(num)) {
          return String(value);
        }
        return getNumberFormat(loc, opts).format(num);
      }
      case "relativeTime": {
        const unit = opts.unit ?? "second";
        const { unit: _u, ...rtOpts } = opts;
        const num = typeof value === "number" ? value : Number(value);
        if (Number.isNaN(num)) {
          return String(value);
        }
        return getRelativeTimeFormat(loc, rtOpts).format(num, unit);
      }
      case "list": {
        if (!Array.isArray(value)) {
          return String(value);
        }
        return getListFormat(loc, opts).format(value);
      }
      case "displayNames": {
        return getDisplayNames(loc, opts).of(value);
      }
      case "pluralRules": {
        const num = typeof value === "number" ? value : Number(value);
        if (Number.isNaN(num)) {
          return String(value);
        }
        return getPluralRules(loc, opts).select(num);
      }
      default:
        return String(value);
    }
  },
});