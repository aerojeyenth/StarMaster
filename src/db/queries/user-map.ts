import type { User } from "../types";

export type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  created_at: string;
  is_guest: number;
  tab_id: string | null;
};

export const USER_COLS = `id, username, password_hash, created_at, is_guest, tab_id` as const;

export function mapUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    password_hash: row.password_hash,
    created_at: row.created_at,
    is_guest: row.is_guest === 1,
    tab_id: row.tab_id,
  };
}
