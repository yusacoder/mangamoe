// Old deployed pages may omit this optional assertion. New mutation callers
// assert the account they rendered; the server always authorizes independently.
export function requireExpectedMember(expected: unknown, actual?: string) {
  if (expected !== undefined && expected !== (actual ?? null)) throw Error("forbidden");
}
