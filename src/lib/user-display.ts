const SEGMENT_SPLIT = /[._-]+/;

export function usernameInitials(username: string): string {
  const segments = username.split(SEGMENT_SPLIT).filter(Boolean);
  const firstSegment = segments[0] ?? username;
  const first = firstSegment.match(/[a-zA-Z0-9]/)?.[0]?.toUpperCase() ?? "?";

  if (segments.length >= 2) {
    const second = segments[1]?.match(/[a-zA-Z0-9]/)?.[0]?.toUpperCase();
    if (second) return `${first}${second}`;
  }

  return first;
}
