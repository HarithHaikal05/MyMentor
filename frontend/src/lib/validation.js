// Shared, framework-free validation rules. Each validator returns a friendly
// message string when the value is invalid, or null when it is acceptable.

export const PASSWORD_MIN_LENGTH = 8;

export function isBlank(value) {
  return !String(value ?? '').trim();
}

export function validateRequired(value, message = 'This field is required.') {
  return isBlank(value) ? message : null;
}

export function validateName(value) {
  const cleaned = String(value ?? '').trim().replace(/\s+/g, ' ');

  if (!cleaned) return 'Enter your full name.';
  if (cleaned.length < 2) return 'Please enter your full name (at least 2 characters).';
  if (cleaned.length > 150) return 'Your name must be 150 characters or fewer.';
  if (/\d/.test(cleaned)) return 'Name cannot contain numbers.';
  if (!/^[\p{L}\s'./-]+$/u.test(cleaned)) {
    return 'Name can only contain letters, spaces, apostrophes, hyphens, periods, and slashes.';
  }
  return null;
}

export function validateUsername(value) {
  const username = String(value ?? '').trim();

  if (!username) return 'Choose a username.';
  if (username.length < 3) return 'Use at least 3 characters.';
  if (username.length > 150) return 'Use 150 characters or fewer.';
  if (!/^[\w.@+-]+$/.test(username)) {
    return 'Use only letters, numbers and @ . + - _ characters.';
  }
  return null;
}

export function validateEmail(value) {
  const email = String(value ?? '').trim();

  if (!email) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Enter a valid email address, for example name@student.usm.my.';
  }
  return null;
}

export function validateUsmEmail(value, domains = []) {
  const basic = validateEmail(value);
  if (basic) return basic;

  if (!domains.length) return null;

  const domain = String(value).trim().toLowerCase().split('@').pop();
  const allowed = domains.some(
    (item) => domain === item.toLowerCase() || domain.endsWith(`.${item.toLowerCase()}`),
  );

  if (!allowed) {
    const formatted = domains.map((item) => `@${item}`).join(' or ');
    return `Please use your USM email address (${formatted}).`;
  }

  return null;
}

export function passwordChecks(value) {
  const password = String(value ?? '');
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    letter: /[A-Za-z]/.test(password),
    number: /[0-9]/.test(password),
  };
}

export function passwordIsStrong(value) {
  const checks = passwordChecks(value);
  return checks.length && checks.letter && checks.number;
}

export function validatePassword(value) {
  const password = String(value ?? '');

  if (!password) return 'Choose a password.';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(password)) return 'Include at least one letter.';
  if (!/[0-9]/.test(password)) return 'Include at least one number.';
  return null;
}

export function validatePasswordConfirm(password, confirm) {
  if (!confirm) return 'Re-enter your password.';
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
}

export function validateLength(value, min, max, label = 'This field') {
  const text = String(value ?? '').trim();

  if (!text) return `${label} is required.`;
  if (min && text.length < min) {
    return `${label} needs at least ${min} characters.`;
  }
  if (max && text.length > max) {
    return `Please keep ${label.toLowerCase()} to ${max} characters or fewer.`;
  }
  return null;
}

export function validateDateNotPast(value) {
  if (!value) return 'Choose a date.';

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const chosen = new Date(`${value}T00:00:00`);

  if (Number.isNaN(chosen.getTime())) return 'Choose a valid date.';
  if (chosen < today) return 'Please choose today or a future date.';
  return null;
}
