import type { BusinessLead, EmailStatus, WebsiteStatus } from '../types/domain.ts';
import { FIELD_LIMITS } from '../types/domain.ts';

export interface ParsedCsvLead {
  name: string;
  category: string;
  city: string;
  address: string;
  phone: string;
  websiteUrl: string;
  websiteStatus: WebsiteStatus;
  primaryEmail: string;
  emailStatus: EmailStatus;
  notes: string;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvLeads(csvText: string): {
  leads: ParsedCsvLead[];
  errors: string[];
} {
  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { leads: [], errors: ['CSV file is empty.'] };
  }

  const lines = normalized.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { leads: [], errors: ['CSV must include a header row and at least one business row.'] };
  }
  if (lines.length > 501) {
    return { leads: [], errors: ['Maximum 500 rows per CSV import for safety. Please split larger files.'] };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findIndex = (...aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const nameIdx = findIndex('name', 'businessname', 'company', 'business');
  const categoryIdx = findIndex('category', 'type', 'industry', 'businesscategory');
  const cityIdx = findIndex('city', 'location', 'town');
  const addressIdx = findIndex('address', 'streetaddress', 'fulladdress');
  const phoneIdx = findIndex('phone', 'phonenumber', 'mobile', 'contactnumber');
  const websiteIdx = findIndex('website', 'websiteurl', 'url', 'site');
  const emailIdx = findIndex('email', 'businessemail', 'emailaddress');
  const notesIdx = findIndex('notes', 'note', 'comments');

  if (nameIdx === -1) {
    return {
      leads: [],
      errors: ['CSV header must contain a "name" or "business_name" column.'],
    };
  }

  const leads: ParsedCsvLead[] = [];
  const errors: string[] = [];
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  for (let i = 1; i < lines.length; i += 1) {
    const row = parseCsvLine(lines[i]);
    const name = (row[nameIdx] || '').trim().slice(0, FIELD_LIMITS.NAME_MAX);
    if (!name) {
      errors.push(`Row ${i + 1}: Skipped because business name is empty.`);
      continue;
    }

    const category = (categoryIdx >= 0 ? row[categoryIdx] : '')?.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX) || 'Other businesses';
    const city = (cityIdx >= 0 ? row[cityIdx] : '')?.trim().slice(0, FIELD_LIMITS.CITY_MAX) || 'Pune';
    const address = (addressIdx >= 0 ? row[addressIdx] : '')?.trim().slice(0, FIELD_LIMITS.ADDRESS_MAX) || '';
    const phone = (phoneIdx >= 0 ? row[phoneIdx] : '')?.trim().slice(0, FIELD_LIMITS.PHONE_MAX) || '';
    const websiteUrl = (websiteIdx >= 0 ? row[websiteIdx] : '')?.trim().slice(0, FIELD_LIMITS.URL_MAX) || '';
    const rawEmail = (emailIdx >= 0 ? row[emailIdx] : '')?.trim().toLowerCase().slice(0, FIELD_LIMITS.EMAIL_MAX) || '';
    const notes = (notesIdx >= 0 ? row[notesIdx] : '')?.trim().slice(0, FIELD_LIMITS.NOTES_MAX) || '';

    const validEmail = rawEmail && emailRegex.test(rawEmail) ? rawEmail : '';
    const emailStatus: EmailStatus = validEmail
      ? 'Found but unverified'
      : rawEmail
      ? 'Invalid'
      : 'Not found';

    const websiteStatus: WebsiteStatus = websiteUrl ? 'Needs Manual Verification' : 'No Website Listed';

    leads.push({
      name,
      category,
      city,
      address,
      phone,
      websiteUrl,
      websiteStatus,
      primaryEmail: validEmail,
      emailStatus,
      notes,
    });
  }

  return { leads, errors };
}

function escapeCsvCell(value: string): string {
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportUserOwnedLeadsCsv(leads: BusinessLead[]): string {
  // Export only user-owned / independently sourced leads (CSV Import or Manual Entry, or user-curated fields)
  const headers = [
    'Business Name',
    'Category',
    'City',
    'Address',
    'Phone',
    'Website URL',
    'Website Status',
    'Primary Email',
    'Email Status',
    'AI Opportunity Score',
    'Lead Status',
    'Discovery Source',
    'Notes',
  ];

  const rows = leads.map((lead) => [
    lead.name,
    lead.category,
    lead.city,
    lead.discoverySource === 'Google Places' ? '' : lead.address,
    lead.discoverySource === 'Google Places' ? '' : lead.phone,
    lead.websiteUrl,
    lead.websiteStatus,
    lead.primaryEmail,
    lead.emailStatus,
    lead.aiOpportunityScore === null ? '' : String(lead.aiOpportunityScore),
    lead.leadStatus,
    lead.discoverySource,
    lead.notes,
  ]);

  return [headers, ...rows].map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')).join('\n');
}
