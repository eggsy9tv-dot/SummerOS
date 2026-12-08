// Firebase Auth needs an email-shaped identifier for password accounts.
// Username accounts use an internal, non-deliverable address; no Gmail is needed.
export const usernameDomain = "users.summeros.invalid";
export const usernamePattern = /^[a-z][a-z0-9._-]{2,29}$/;
export function usernameEmail(input: string): string {
  const username = input.trim().toLowerCase();
  if (!usernamePattern.test(username)) throw Error("Use 3–30 characters: letters, numbers, dots, underscores or hyphens. Start with a letter.");
  return `${username}@${usernameDomain}`;
}
export function loginEmail(input: string): string {
  const value = input.trim().toLowerCase();
  return value.includes("@") ? value : usernameEmail(value);
}
export function isUsernameEmail(email: string | null | undefined): boolean {
  return Boolean(email?.toLowerCase().endsWith(`@${usernameDomain}`));
}
export function accountLabel(email: string): string {
  return isUsernameEmail(email) ? email.split("@")[0] : email;
}
