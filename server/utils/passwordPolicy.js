// server/utils/passwordPolicy.js
//
// One password rule for every password the ERP sets (staff users, portal
// accounts): at least 8 characters with at least one letter and one number.
// Only checked when a password is SET or CHANGED, never on login, so existing
// passwords keep working.
const MIN_LENGTH = 8;

// Returns a plain-language problem, or null when the password is fine.
function passwordProblem(password) {
  const pw = String(password ?? '');
  if (pw.length < MIN_LENGTH) return `Password must be at least ${MIN_LENGTH} characters.`;
  if (pw.length > 128) return 'Password must be 128 characters or fewer.';
  if (!/[A-Za-z]/.test(pw)) return 'Password must contain at least one letter.';
  if (!/[0-9]/.test(pw)) return 'Password must contain at least one number.';
  return null;
}

module.exports = { MIN_LENGTH, passwordProblem };
