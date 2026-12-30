#!/bin/sh
# Verify the importer against the actual native SQLite binding and NextFaster dump.
# Usage: sh tools/seed-verify.sh [--full]
set -eu
cd "$(dirname "$0")/.."
mkdir -p reports
work=$(mktemp -d "$PWD/reports/seed-verify.XXXXXX")
trap 'rm -rf "$work"' EXIT
export DATABASE_PATH="$work/catalog.db" SEED_ZIP_PATH="$PWD/data/data.zip" SEED_SQL_PATH="$work/input.sql"
cp seed.blood database.blood schema.sql "$work"
mkdir "$work/native"
cp native/runtime.c "$work/native"
awk '/^    deps:/ {skip=1} /^    ffi:/ {skip=0} !skip' package.blood > "$work/package.blood"
cd "$work"
cat > main.blood <<'BLOOD'
namespace starmaster
fn col(row: Map<str,str>, key: str) -> str { row.get(key) ?? "" }
pub fn main() -> u8 {
    provide { Native, std.sys.Host } {
        if !exec(std.sys.Fs.read_text("schema.sql") ?? "", []) { return 1 }
        seed()
    }
}
BLOOD
blood --all-errors check
blood lint seed.blood
blood build -o check-seed
query() { sqlite3 -bail "$DATABASE_PATH" "$1"; }
expect() {
    actual=$(query "$2")
    if [ "$actual" != "$1" ]; then
        echo "Expected '$1', got '$actual' for $2" >&2
        exit 1
    fi
}
check_index() {
    expect wal 'PRAGMA journal_mode'
    expect '' 'PRAGMA foreign_key_check'
    expect "$1" 'SELECT count(*) FROM products'
    expect "$1" 'SELECT count(*) FROM products_fts_docsize'
    expect "$1" 'SELECT sum(product_count) FROM subcategories'
    expect "$1" 'SELECT sum(product_count) FROM categories'
    expect "$1" "SELECT value FROM meta WHERE key='product_count'"
    expect 1 "SELECT count(*) FROM products_fts JOIN products p ON products_fts.rowid=p.rowid WHERE products_fts MATCH 'graphite' AND p.slug='soft-lead-02'"
    expect 2b5c900d6050bc1f.jpg "SELECT key FROM image_sources JOIN products ON url=image_url WHERE slug='soft-lead-02'"
}
unset FORCE_RESEED FORCE_SEED_INDEX
export SEED_PRODUCT_LIMIT=350
./check-seed
check_index 350
expect 350 'SELECT count(*) FROM subcategories WHERE product_count=1'
expect 350 'SELECT count(*) FROM subcategories'
stamp=$(query "SELECT value FROM meta WHERE key='seeded_at'")
printf 'COPY public.products FROM stdin;\ninvalid\n' > "$SEED_SQL_PATH"
./check-seed
expect "$stamp" "SELECT value FROM meta WHERE key='seeded_at'"
if FORCE_RESEED=1 ./check-seed; then
    echo "Accepted malformed dump" >&2
    exit 1
fi
check_index 350
query 'DROP TABLE products_fts'
./check-seed
check_index 350
if [ "${1:-}" = --full ]; then
    unset SEED_PRODUCT_LIMIT
    SEED_SQL_PATH="$work/missing" FORCE_RESEED=1 ./check-seed
    check_index 1008768
fi
