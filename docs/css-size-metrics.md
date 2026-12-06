# CSS size metrics

Recorded while shrinking [`public/styles.css`](../public/styles.css) and adding critical CSS for FCP.

## `styles.css` (full sheet, deferred after critical)

### Before (theme consolidation baseline)

| Layer | Bytes |
|-------|------:|
| Source (`public/styles.css`) | 57,255 |
| Minified (Lightning CSS) | 46,607 |
| Gzip (minified) | 8,902 |
| Brotli (precompressed sidecar) | 9,482 |

### After theme consolidation

| Layer | Bytes | Δ |
|-------|------:|--:|
| Source | 55,212 | −2,043 |
| Minified | 44,635 | −1,972 |
| Gzip | 8,853 | −49 |
| Brotli | 9,425 | −57 |

### Current (with deferred delivery)

| Layer | Bytes |
|-------|------:|
| Source | 59,530 |
| Minified | 49,102 |
| Gzip | 10,236 |
| Brotli | 10,808 |

## `critical.css` (inlined in HTML `<head>`)

Curated above-the-fold shell + home/catalog/product hero rules. Full `styles.css` and page sheets load via preload → stylesheet (nonce script).

| Layer | Bytes |
|-------|------:|
| Source (`public/critical.css`) | 24,665 |
| Minified (Lightning CSS) | 20,658 |
| Gzip (minified) | 5,100 |
| Brotli | 5,241 |

Regenerate sidecars: `bun run precompress:static`. Audit classes: `bun run audit:css`. Bump [`STYLES_CACHE_VERSION`](../src/lib/styles-cache-version.ts) when linked CSS changes.
