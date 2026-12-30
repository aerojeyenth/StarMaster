#!/bin/sh
# Offline integration test: real SQLite and libvips, fixture-only curl, no app data.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d "$PWD/tools/images-check.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/native" "$work/bin"
cp database.blood images.blood "$work/"
cp native/runtime.c "$work/native/"
awk '/^    deps:/ {skip=1} /^    ffi:/ {skip=0} !skip' package.blood > "$work/package.blood"
export FIXTURE="$PWD/public/datastar-rocket-48.png" DATABASE_PATH="$work/test.db"
export DATA_DIR="$work/files" TMPDIR="$work" PATH="$work/bin:$PATH"
unset ORIGINALS_DIR IMAGE_CACHE_DIR IMAGE_CDN_BASE_URL STATIC_CDN_BASE_URL
cd "$work"
cat > bin/curl <<'SH'
#!/bin/sh
set -eu
test "$1" = --disable
for arg do last=$arg; done
test "$last" = 'https://test.public.blob.vercel-storage.com/photo.jpg?x=1&y=2'
cat "$FIXTURE"
SH
chmod +x bin/curl
cat > main.blood <<'BLOOD'
namespace starmaster
fn col(row: Map<str,str>, key: str) -> str { row.get(key) ?? "" }
fn param(query: str, key: str) -> str { std.url.query_param(query, key) ?? "" }
pub fn main() -> u8 {
    provide { Native, std.sys.Host } {
        let url = "https://test.public.blob.vercel-storage.com/photo.jpg?x=1&y=2"
        let key = image_key(url)
        if !env("IMAGE_CDN_BASE_URL").is_empty() {
            if img(key, 72, 72) != "https://cdn.example/img/$key-w48-q65.webp" { return 11 }
            if img(key, 73, 73) != "https://cdn.example/img/$key-w96-q80.webp" { return 12 }
            if img("invalid", 0, 0) != "https://cdn.example/static/placeholder.svg" { return 13 }
            return 0
        }
        if img(key, 0, 0) != "/img/$key?w=48&q=65" { return 1 }
        if img(key, 500, 100) != "/img/$key?w=512&q=90" { return 2 }
        if img(url, 40, 80) != url { return 3 }
        if img("https://public.blob.vercel-storage.com.example.org/a.jpg", 0, 0) != "/placeholder.svg" { return 4 }
        if !optimized_image("../123456789abcd.jpg", "").is_empty() { return 5 }
        if !exec("CREATE TABLE image_sources(key TEXT PRIMARY KEY, url TEXT); CREATE TABLE categories(image_url TEXT); CREATE TABLE subcategories(image_url TEXT); CREATE TABLE products(image_url TEXT)", []) { return 6 }
        if !exec("INSERT INTO products VALUES (?)", [url.clone()]) || warm_images(true) != 0 { return 7 }
        if rows("SELECT image_url FROM products WHERE image_url = ?", [key.clone()]).len() != 1 { return 8 }
        let original = "${env("DATA_DIR")}/originals/$key"
        if (try std.sys.Fs.remove(original)).is_err() { return 9 }
        let bytes = optimized_image(key, "w=44&q=79.5")
        if bytes.is_empty() || (try std.sys.Fs.write("response.webp", bytes)).is_err() { return 10 }
        if std.sys.Fs.exists("${env("DATA_DIR")}/img-cache") ?? true { return 14 }
        if warm_images(false) != 0 { return 15 }
        warm_images(false)
    }
}
BLOOD
blood --all-errors check
blood lint images.blood
blood build --dev -o check-images
./check-images
IMAGE_CDN_BASE_URL=' https://cdn.example/img/// ' STATIC_CDN_BASE_URL='https://cdn.example/static/' ./check-images
set -- files/img-cache/*.webp
test "$#" = 12
cmp response.webp files/img-cache/*-w40-q80.webp
test "$(vipsheader -f width response.webp)" = 40
test "$(vipsheader -f width files/img-cache/*-w512-q65.webp)" = 48
