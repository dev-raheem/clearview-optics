// Enquiry validation shared by the local server (server.js) and the Cloudflare Worker (worker/index.js).

export const MAX_BODY_BYTES = 16 * 1024;

export const MODELS = [
  'Compact Counter Model (30 sq. ft.)',
  'Premium Display Model (up to 100 sq. ft.)',
  'Not sure yet - need guidance',
];

// Strip control characters; keep line breaks only where asked.
export function clean(value, max, { multiline = false } = {}) {
  if (typeof value !== 'string') return '';
  const pattern = multiline ? /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g;
  return value.replace(pattern, ' ').trim().slice(0, max);
}

// True when the hidden "website" field was filled: almost always a bot.
export function isSpam(input) {
  return typeof input?.website === 'string' && input.website.trim() !== '';
}

// Returns { entry, fields }: the cleaned enquiry, and an error message per invalid field.
export function validateEnquiry(input) {
  const entry = {
    hospital: clean(input.hospital, 120),
    name: clean(input.name, 80),
    phone: clean(input.phone, 20),
    email: clean(input.email, 120),
    city: clean(input.city, 60),
    model: clean(input.model, 60),
    message: clean(input.message, 1000, { multiline: true }),
  };
  const fields = {};
  if (entry.hospital.length < 2) fields.hospital = 'Please enter the hospital or clinic name.';
  if (entry.name.length < 2) fields.name = "Please enter the contact person's name.";
  const digits = entry.phone.replace(/\D/g, '');
  if (!/^[+\d\s()-]+$/.test(entry.phone) || digits.length < 10 || digits.length > 13) {
    fields.phone = 'Please enter a valid phone number (10 digits or more).';
  }
  if (entry.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(entry.email)) {
    fields.email = 'Please enter a valid email address.';
  }
  if (!MODELS.includes(entry.model)) entry.model = MODELS[2];
  return { entry, fields };
}
