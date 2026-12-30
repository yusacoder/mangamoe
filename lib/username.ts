/** Login-account handles remain ASCII. Fold Unicode compatibility forms and Turkish I consistently with the database. */
export const normalizeUsername = (value: string): string =>
  value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[A-Z]/g, ch => ch.toLowerCase());
export const validUsername = (value: string): boolean => /^[a-z0-9_]{3,30}$/.test(value);
export const USERNAME_PATTERN = "[a-z0-9_]{3,30}";
