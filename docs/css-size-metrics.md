# `styles.css` size metrics

Recorded while shrinking [`public/styles.css`](../public/styles.css) (see theme/icon consolidation).

## Before

| Layer | Bytes |
|-------|------:|
| Source (`public/styles.css`) | 57,255 |
| Minified (Lightning CSS) | 46,607 |
| Gzip (minified) | 8,902 |
| Brotli (precompressed sidecar) | 9,482 |

## After (theme consolidation, icon URLs, icon pseudo dedup)

| Layer | Bytes | Δ |
|-------|------:|--:|
| Source | 55,212 | −2,043 |
| Minified | 44,635 | −1,972 |
| Gzip | 8,853 | −49 |
| Brotli | 9,425 | −57 |

Regenerate sidecars: `bun run precompress:static`. Audit classes: `bun run audit:css`.