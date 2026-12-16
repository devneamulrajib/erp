// Shared CRM vocabulary and CSV / spreadsheet reading.
// Status names follow the office app's client pipeline, and the older
// Lead / Contacted / Negotiation / Closed / Lost labels still import.

const STATUSES = ['New Lead', 'Follow Up', 'Visit', 'Booking Completed', 'Junk Lead'];
const TYPES = ['Buyer', 'Seller', 'Tenant', 'Landlord', 'Investor'];
const PURPOSES = ['Invest', 'Living', 'Rent'];
const SOURCES = ['Referral', 'Walk-in', 'Website', 'Facebook', 'Call Center', 'Agent Network', 'Other'];
const PROPERTY_TYPES = ['Apartment', 'Villa', 'Plot/Land', 'Commercial', 'Office Space', 'Townhouse'];
const PRIORITIES = ['High', 'Medium', 'Low'];
const CALL_OUTCOMES = ['Answered', 'Busy', 'No Answer', 'Switched Off', 'Wrong Number'];
const CALL_METHODS = ['Call', 'WhatsApp'];
const LEAD_STATUSES = ['Interested', 'Not Interested', 'Followup', 'Dropped'];
const FOLLOW_STATUSES = ['pending', 'completed', 'missed', 'rescheduled'];
const VISIT_STATUSES = ['upcoming', 'completed', 'cancelled'];

const LEGACY_STATUS = {
  lead: 'New Lead',
  'new lead': 'New Lead',
  contacted: 'Follow Up',
  'follow up': 'Follow Up',
  'follow-up': 'Follow Up',
  followup: 'Follow Up',
  negotiation: 'Visit',
  visit: 'Visit',
  closed: 'Booking Completed',
  'booking completed': 'Booking Completed',
  won: 'Booking Completed',
  lost: 'Junk Lead',
  'junk lead': 'Junk Lead',
  junk: 'Junk Lead',
};

function pick(list, value, fallback) {
  const raw = String(value || '').trim();
  if (!raw) return fallback;
  const hit = list.find((item) => item.toLowerCase() === raw.toLowerCase());
  return hit || fallback;
}

function normStatus(value) {
  const key = String(value || '').trim().toLowerCase();
  if (!key) return 'New Lead';
  if (LEGACY_STATUS[key]) return LEGACY_STATUS[key];
  return pick(STATUSES, value, 'New Lead');
}

function normPriority(value) {
  return pick(PRIORITIES, value, 'Medium');
}

function normType(value) {
  return pick(TYPES, value, 'Buyer');
}

function normPurpose(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return pick(PURPOSES, value, raw.slice(0, 30));
}

function normTags(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  const clean = [];
  list.forEach((tag) => {
    const t = String(tag || '').trim();
    if (t && !clean.some((x) => x.toLowerCase() === t.toLowerCase())) clean.push(t.slice(0, 40));
  });
  return clean.join(', ').slice(0, 255);
}

function moneyOrNull(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function text(value, max = 255) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  return s.slice(0, max);
}

const HEADER_ALIASES = {
  name: 'name',
  fullname: 'name',
  'full name': 'name',
  client: 'name',
  profession: 'profession',
  designation: 'designation',
  company: 'company',
  'company/org': 'company',
  organization: 'company',
  organisation: 'company',
  phone: 'phone',
  mobile: 'phone',
  'alternative number': 'altPhone',
  altphone: 'altPhone',
  alt_phone: 'altPhone',
  'alt phone': 'altPhone',
  email: 'email',
  type: 'type',
  'client type': 'type',
  purpose: 'purpose',
  status: 'status',
  source: 'source',
  propertytype: 'propertyType',
  'property type': 'propertyType',
  budgetmin: 'budgetMin',
  'budget min': 'budgetMin',
  'budget min (bdt)': 'budgetMin',
  budgetmax: 'budgetMax',
  'budget max': 'budgetMax',
  'budget max (bdt)': 'budgetMax',
  location: 'location',
  'preferred location': 'location',
  address: 'address',
  'requirments/land': 'reqLand',
  'requirements/land': 'reqLand',
  reqland: 'reqLand',
  'land requirement': 'reqLand',
  'requirements/flat': 'reqFlat',
  'requirments/flat': 'reqFlat',
  reqflat: 'reqFlat',
  'flat requirement': 'reqFlat',
  'requirments/facing': 'reqFacing',
  'requirements/facing': 'reqFacing',
  reqfacing: 'reqFacing',
  'facing preference': 'reqFacing',
  remarks: 'notes',
  notes: 'notes',
  'notes / remarks': 'notes',
  priority: 'priority',
  tags: 'tags',
  projectinterest: 'projectInterest',
  'project interest': 'projectInterest',
};

function headerKey(label) {
  const key = String(label || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return HEADER_ALIASES[key] || HEADER_ALIASES[key.replace(/[^a-z0-9]+/g, '')] || null;
}

function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    const next = src[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') inQuotes = false;
      else field += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') field += char;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  const filled = rows.filter((r) => r.some((cell) => String(cell || '').trim()));
  if (!filled.length) return [];
  const headers = filled[0].map(headerKey);
  return filled.slice(1).map((cells) => {
    const obj = {};
    headers.forEach((key, i) => {
      if (key) obj[key] = cells[i] == null ? '' : String(cells[i]).trim();
    });
    return obj;
  }).filter((obj) => Object.keys(obj).length);
}

function rowsFromSheet(buffer) {
  const XLSX = require('xlsx');
  const book = XLSX.read(buffer, { type: 'buffer' });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) return [];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  if (!matrix.length) return [];
  const headers = matrix[0].map(headerKey);
  return matrix.slice(1).map((cells) => {
    const obj = {};
    headers.forEach((key, i) => {
      if (key) obj[key] = cells[i] == null ? '' : String(cells[i]).trim();
    });
    return obj;
  }).filter((obj) => Object.values(obj).some((v) => String(v || '').trim()));
}

function clientPayload(body, { partial } = {}) {
  const src = body || {};
  const has = (key) => !partial || Object.prototype.hasOwnProperty.call(src, key);
  const out = {};
  if (has('name')) out.name = text(src.name, 150);
  if (has('profession')) out.profession = text(src.profession, 100);
  if (has('designation')) out.designation = text(src.designation, 100);
  if (has('company')) out.company = text(src.company, 150);
  if (has('phone')) out.phone = text(src.phone, 40);
  if (has('altPhone')) out.altPhone = text(src.altPhone, 40);
  if (has('email')) out.email = text(src.email, 150);
  if (has('type')) out.type = normType(src.type);
  if (has('purpose')) out.purpose = normPurpose(src.purpose);
  if (has('status')) out.status = normStatus(src.status);
  if (has('priority')) out.priority = normPriority(src.priority);
  if (has('source')) out.source = text(src.source, 50) || 'Referral';
  if (has('propertyType')) out.propertyType = text(src.propertyType, 50);
  if (has('projectInterest')) out.projectInterest = text(src.projectInterest, 150);
  if (has('budgetMin')) out.budgetMin = moneyOrNull(src.budgetMin);
  if (has('budgetMax')) out.budgetMax = moneyOrNull(src.budgetMax);
  if (has('location')) out.location = text(src.location, 150);
  if (has('address')) out.address = text(src.address, 255);
  if (has('reqLand')) out.reqLand = text(src.reqLand, 255);
  if (has('reqFlat')) out.reqFlat = text(src.reqFlat, 255);
  if (has('reqFacing')) out.reqFacing = text(src.reqFacing, 255);
  if (has('notes')) out.notes = text(src.notes, 4000);
  if (has('tags')) out.tags = normTags(src.tags);
  return out;
}

function shapeClient(row) {
  const plain = row.get ? row.get({ plain: true }) : { ...row };
  return {
    ...plain,
    budgetMin: plain.budgetMin == null ? null : Number(plain.budgetMin),
    budgetMax: plain.budgetMax == null ? null : Number(plain.budgetMax),
    tags: plain.tags || '',
  };
}

module.exports = {
  STATUSES,
  TYPES,
  PURPOSES,
  SOURCES,
  PROPERTY_TYPES,
  PRIORITIES,
  CALL_OUTCOMES,
  CALL_METHODS,
  LEAD_STATUSES,
  FOLLOW_STATUSES,
  VISIT_STATUSES,
  normStatus,
  normPriority,
  normType,
  normTags,
  parseCsv,
  rowsFromSheet,
  clientPayload,
  shapeClient,
  text,
};
