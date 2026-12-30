#include <sodium.h>
#include <sqlite3.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Statements and transaction state never cross a worker or an async boundary.
static _Thread_local sqlite3 *writer, *reader;
static _Thread_local sqlite3_stmt *stmt;

static bool db_error(sqlite3 *db) {
    fprintf(stderr, "sqlite: %s\n", sqlite3_errmsg(db));
    return false;
}

static bool open_db(sqlite3 **db, int flags) {
    if (*db) return true;
    const char *path = getenv("DATABASE_PATH");
    if (!path || !*path) path = "data/blood.db";
    if (sqlite3_open_v2(path, db, flags, NULL) != SQLITE_OK) goto failure;
    sqlite3_busy_timeout(*db, 3000);
    if (sqlite3_exec(*db, "PRAGMA foreign_keys=ON; PRAGMA cache_size=-8192;",
                     NULL, NULL, NULL) != SQLITE_OK) goto failure;
    return true;
failure:
    db_error(*db);
    sqlite3_close(*db);
    *db = NULL;
    return false;
}

void sm_finish(void) {
    sqlite3_finalize(stmt);
    stmt = NULL;
}

bool sm_prepare(const char *sql, size_t len, bool script) {
    if (stmt || !len || len > INT32_MAX || memchr(sql, 0, len)) return false;
    if (!open_db(&writer, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE)) return false;
    if (script) {
        char *copy = strndup(sql, len);
        if (!copy) return false;
        int rc = sqlite3_exec(writer, copy, NULL, NULL, NULL);
        free(copy);
        return rc == SQLITE_OK || db_error(writer);
    }
    sqlite3 *db = writer;
    if (sqlite3_get_autocommit(writer) && len > 7 && !sqlite3_strnicmp(sql, "SELECT ", 7)
        && !getenv("SM_SINGLE_CONNECTION") && !getenv("SM_SEEDING")
        && !strstr(sqlite3_db_filename(writer, "main"), ":memory:")
        && *sqlite3_db_filename(writer, "main")) {
        if (!open_db(&reader, SQLITE_OPEN_READONLY)) return false;
        db = reader;
    }
    if (sqlite3_prepare_v2(db, sql, (int)len, &stmt, NULL) != SQLITE_OK) return db_error(db);
    return stmt != NULL;
}

bool sm_bind(uint64_t index, const char *value, size_t len) {
    return stmt && index <= INT32_MAX && len <= INT32_MAX &&
           sqlite3_bind_text(stmt, (int)index, len ? value : "", (int)len, SQLITE_TRANSIENT) == SQLITE_OK;
}

int64_t sm_step(void) {
    if (!stmt) return -1;
    switch (sqlite3_step(stmt)) {
        case SQLITE_DONE: return 0;
        case SQLITE_ROW: return sqlite3_column_count(stmt);
        default: db_error(sqlite3_db_handle(stmt)); return -1;
    }
}

uint64_t sm_column(uint64_t i, bool name, char *out, size_t cap) {
    if (!stmt || i >= (uint64_t)sqlite3_column_count(stmt)) return 0;
    const char *value = name ? sqlite3_column_name(stmt, i) : (const char *)sqlite3_column_text(stmt, i);
    if (!value) return 0;
    size_t len = name ? strlen(value) : (size_t)sqlite3_column_bytes(stmt, i);
    if (len && len <= cap) memcpy(out, value, len);
    return len;
}

uint64_t sm_env(const char *key, size_t len, char *out, size_t cap) {
    char name[128];
    if (!len || len >= sizeof(name)) return 0;
    memcpy(name, key, len);
    name[len] = 0;
    const char *s = getenv(name);
    if (!s || strlen(s) > cap) return 0;
    memcpy(out, s, strlen(s));
    return strlen(s);
}

void sm_random(unsigned char *out, size_t cap) {
    if (sodium_init() < 0) abort();
    randombytes_buf(out, cap);
}

void sm_digest(const unsigned char *value, size_t len, unsigned char *out, size_t cap) {
    if (cap != crypto_hash_sha256_BYTES) abort();
    crypto_hash_sha256(out, value, len);
}

uint64_t sm_hash_password(const char *password, size_t len, char *out, size_t cap) {
    if (sodium_init() < 0 || cap < crypto_pwhash_STRBYTES ||
        crypto_pwhash_str(out, password, len, crypto_pwhash_OPSLIMIT_INTERACTIVE,
                         crypto_pwhash_MEMLIMIT_INTERACTIVE) != 0) return 0;
    return strlen(out);
}

bool sm_verify_password(const char *password, size_t len, const char *hash, size_t n) {
    char encoded[crypto_pwhash_STRBYTES] = {0};
    if (sodium_init() < 0 || !n || n >= sizeof(encoded)) return false;
    memcpy(encoded, hash, n);
    return crypto_pwhash_str_verify(encoded, password, len) == 0;
}
