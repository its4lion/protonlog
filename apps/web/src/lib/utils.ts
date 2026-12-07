export { cn } from "@protonlog/ui/lib/utils";

/** Parse an untrusted JSON object without letting a malformed row crash a page. */
export function parseJsonObject<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as T) : null;
  } catch {
    return null;
  }
}
