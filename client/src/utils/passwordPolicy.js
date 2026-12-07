// Same rule the server enforces (server/utils/passwordPolicy.js):
// at least 8 characters with at least one letter and one number.
export const PASSWORD_HINT = 'At least 8 characters, with a letter and a number.';

export function passwordProblem(password) {
  const pw = String(password ?? '');
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password must be 128 characters or fewer.';
  if (!/[A-Za-z]/.test(pw)) return 'Password must contain at least one letter.';
  if (!/[0-9]/.test(pw)) return 'Password must contain at least one number.';
  return '';
}
