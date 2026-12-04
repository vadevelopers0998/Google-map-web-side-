import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRateLimiter } from './server/rateLimit.ts';
import { validatePublicHttpUrl } from './server/ssrf.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_AI_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Pune: { lat: 18.5204, lng: 73.8567 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  'Pimpri-Chinchwad': { lat: 18.6298, lng: 73.7997 },
  Nashik: { lat: 19.9975, lng: 73.7898 },
  Nagpur: { lat: 21.1458, lng: 79.0882 },
  Thane: { lat: 19.2183, lng: 72.9781 },
  Kolhapur: { lat: 16.705, lng: 74.2433 },
  Solapur: { lat: 17.6599, lng: 75.9064 },
  Satara: { lat: 17.6805, lng: 74.0183 },
  Sangli: { lat: 16.8524, lng: 74.5815 },
  'Chhatrapati Sambhajinagar': { lat: 19.8762, lng: 75.3433 },
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeHeaderLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeMimeSubject(subject: string): string {
  const clean = sanitizeHeaderLine(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  const encoded = Buffer.from(clean, 'utf8').toString('base64');
  return `=?UTF-8?B?${encoded}?=`;
}

async function safeFetchPublicPage(startUrl: string): Promise<{
  finalUrl: string;
  status: number;
  html: string;
}> {
  let currentUrl = await validatePublicHttpUrl(startUrl);
  let redirects = 0;

  while (redirects <= 2) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);

    try {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'LeadHunterAI-WebsiteVerifier/1.0 (+public-business-check)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { finalUrl: currentUrl.toString(), status: response.status, html: '' };
        }
        const resolved = new URL(location, currentUrl).toString();
        currentUrl = await validatePublicHttpUrl(resolved);
        redirects += 1;
        continue;
      }

      const contentType = response.headers.get('content-type') || '';
      let html = '';
      if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml') || contentType === '') {
        const rawText = await response.text();
        html = rawText.slice(0, 500_000);
      }

      return { finalUrl: currentUrl.toString(), status: response.status, html };
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('Too many redirects while checking website.');
}

function extractPublicContactsFromHtml(html: string, baseUrl: string) {
  const emailsSet = new Set<string>();
  const phonesSet = new Set<string>();
  let contactPageUrl: string | null = null;

  if (!html) {
    return { emails: [], phones: [], contactPageUrl };
  }

  const mailtoMatches = html.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi);
  for (const match of mailtoMatches) {
    const email = match[1].toLowerCase().trim();
    if (!isIgnoredEmail(email)) {
      emailsSet.add(email);
    }
  }

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const textEmails = stripped.matchAll(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g);
  for (const match of textEmails) {
    const email = match[1].toLowerCase().trim();
    if (!isIgnoredEmail(email)) {
      emailsSet.add(email);
    }
  }

  const telMatches = html.matchAll(/tel:([+\d][\d\s()-]{6,20})/gi);
  for (const match of telMatches) {
    const phone = match[1].trim();
    if (phone.length >= 7 && phone.length <= 25) {
      phonesSet.add(phone);
    }
  }

  const contactLinkMatches = html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi);
  const baseOrigin = new URL(baseUrl).origin;
  for (const match of contactLinkMatches) {
    const href = match[1].trim();
    const anchorText = match[2].replace(/<[^>]+>/g, '').toLowerCase();
    if (/contact/i.test(href) || /contact/i.test(anchorText)) {
      try {
        const resolved = new URL(href, baseUrl);
        if (resolved.origin === baseOrigin && (resolved.protocol === 'http:' || resolved.protocol === 'https:')) {
          contactPageUrl = resolved.toString();
          break;
        }
      } catch {
        // Ignore malformed relative href
      }
    }
  }

  return {
    emails: Array.from(emailsSet).slice(0, 8),
    phones: Array.from(phonesSet).slice(0, 5),
    contactPageUrl,
  };
}

function isIgnoredEmail(email: string): boolean {
  const blockedDomains = [
    'example.com',
    'example.org',
    'sentry.io',
    'wixpress.com',
    'wix.com',
    'squarespace.com',
    'wordpress.org',
    'w3.org',
    'schema.org',
  ];
  const domain = email.split('@')[1] || '';
  if (blockedDomains.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return true;
  }
  if (/\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i.test(email)) {
    return true;
  }
  return false;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const placesLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, name: 'places-search' });
  const verifyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, name: 'website-verify' });
  const aiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, name: 'gemini-ai' });
  const gmailLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15, name: 'gmail-send' });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const resolveApkPath = (): string | null => {
    const candidates = [
      path.resolve(__dirname, 'public', 'lead-hunter-ai.apk'),
      path.resolve(__dirname, 'dist', 'lead-hunter-ai.apk'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  };

  app.get('/api/android/apk-status', (_req, res) => {
    const apkPath = resolveApkPath();
    if (!apkPath) {
      return res.json({
        available: false,
        fileName: 'lead-hunter-ai.apk',
        sizeBytes: null,
        downloadUrl: null,
      });
    }
    const stat = fs.statSync(apkPath);
    return res.json({
      available: true,
      fileName: 'lead-hunter-ai.apk',
      sizeBytes: stat.size,
      downloadUrl: '/api/android/apk-download',
    });
  });

  app.get('/api/android/apk-download', (_req, res) => {
    const apkPath = resolveApkPath();
    if (!apkPath) {
      return res.status(404).json({
        error:
          'No compiled APK file is present yet. Build lead-hunter-ai.apk using .github/workflows/android-apk.yml or Android Studio and place it in public/lead-hunter-ai.apk.',
      });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="lead-hunter-ai.apk"');
    return res.sendFile(apkPath);
  });

  // Google Places API (New) proxy
  app.post('/api/places/search', placesLimiter, async (req, res) => {
    try {
      const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
      if (!apiKey) {
        return res.status(503).json({ error: 'Google Maps API key is not configured on the server.' });
      }

      const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
      const customCity = typeof req.body?.customCity === 'string' ? req.body.customCity.trim() : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
      const radiusKm = Number(req.body?.radiusKm ?? 15);
      const maxResults = Math.min(20, Math.max(1, Number(req.body?.maxResults ?? 20)));
      const pageToken = typeof req.body?.pageToken === 'string' ? req.body.pageToken.trim() : undefined;

      const resolvedCity = city === 'Other Maharashtra cities' ? customCity : city;
      if (!resolvedCity || resolvedCity.length > 80) {
        return res.status(400).json({ error: 'Please select or enter a valid Maharashtra city.' });
      }
      if (!category || category.length > 80) {
        return res.status(400).json({ error: 'Please select a valid business category.' });
      }

      const textQuery = `${category} in ${resolvedCity}, Maharashtra, India`;
      const payload: Record<string, unknown> = {
        textQuery,
        languageCode: 'en',
        regionCode: 'IN',
        pageSize: maxResults,
      };

      const cityCenter = CITY_COORDS[resolvedCity];
      if (cityCenter && Number.isFinite(radiusKm) && radiusKm > 0 && radiusKm <= 50) {
        payload.locationBias = {
          circle: {
            center: {
              latitude: cityCenter.lat,
              longitude: cityCenter.lng,
            },
            radius: radiusKm * 1000,
          },
        };
      }

      if (pageToken) {
        payload.pageToken = pageToken;
      }

      const fieldMask = [
        'places.id',
        'places.displayName',
        'places.formattedAddress',
        'places.shortFormattedAddress',
        'places.location',
        'places.primaryTypeDisplayName',
        'places.websiteUri',
        'places.nationalPhoneNumber',
        'places.internationalPhoneNumber',
        'places.rating',
        'places.userRatingCount',
        'places.googleMapsUri',
        'places.businessStatus',
        'nextPageToken',
      ].join(',');

      const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          'X-Goog-FieldMask': fieldMask,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const statusCode = response.status;
        const upstreamStatus = data?.error?.status;
        const quotaExceeded = statusCode === 429 || upstreamStatus === 'RESOURCE_EXHAUSTED';
        return res.status(statusCode).json({
          error: data?.error?.message || `Google Places request failed (${statusCode}).`,
          quotaExceeded,
        });
      }

      const places = Array.isArray(data.places)
        ? data.places.map((p: Record<string, any>) => {
            const websiteUrl = typeof p.websiteUri === 'string' ? p.websiteUri : '';
            return {
              placeId: String(p.id || ''),
              name: String(p.displayName?.text || 'Unnamed Business'),
              category: String(p.primaryTypeDisplayName?.text || category),
              city: resolvedCity,
              address: String(p.shortFormattedAddress || p.formattedAddress || ''),
              phone: String(p.internationalPhoneNumber || p.nationalPhoneNumber || ''),
              websiteUrl,
              websiteStatus: websiteUrl ? 'Website Found' : 'No Website Listed',
              googleMapsUri: String(p.googleMapsUri || ''),
              rating: typeof p.rating === 'number' ? p.rating : null,
              userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
              lat: typeof p.location?.latitude === 'number' ? p.location.latitude : null,
              lng: typeof p.location?.longitude === 'number' ? p.location.longitude : null,
            };
          })
        : [];

      return res.json({
        places,
        nextPageToken: typeof data.nextPageToken === 'string' ? data.nextPageToken : null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to search Google Places.';
      return res.status(500).json({ error: message });
    }
  });

  // SSRF-safe website verification & public contact page researcher
  app.post('/api/research/verify-website', verifyLimiter, async (req, res) => {
    try {
      const websiteUrl = typeof req.body?.websiteUrl === 'string' ? req.body.websiteUrl.trim() : '';

      if (!websiteUrl) {
        return res.json({
          websiteStatus: 'No Website Listed',
          reachable: false,
          finalUrl: '',
          httpStatus: null,
          emails: [],
          phones: [],
          contactPageUrl: null,
          notes:
            'No website URL is listed on this record. Note: an empty field indicates no website was listed, not proof that none exists elsewhere.',
        });
      }

      let homeResult: { finalUrl: string; status: number; html: string };
      try {
        homeResult = await safeFetchPublicPage(websiteUrl);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Website could not be reached.';
        return res.json({
          websiteStatus: 'Website Unreachable',
          reachable: false,
          finalUrl: websiteUrl,
          httpStatus: null,
          emails: [],
          phones: [],
          contactPageUrl: null,
          notes: `Website check failed: ${msg}`,
        });
      }

      if (homeResult.status >= 400) {
        return res.json({
          websiteStatus: 'Website Unreachable',
          reachable: false,
          finalUrl: homeResult.finalUrl,
          httpStatus: homeResult.status,
          emails: [],
          phones: [],
          contactPageUrl: null,
          notes: `Website responded with HTTP ${homeResult.status}.`,
        });
      }

      const homeContacts = extractPublicContactsFromHtml(homeResult.html, homeResult.finalUrl);
      const emailSet = new Set<string>(homeContacts.emails);
      const phoneSet = new Set<string>(homeContacts.phones);

      if (homeContacts.contactPageUrl && homeContacts.contactPageUrl !== homeResult.finalUrl) {
        try {
          const contactResult = await safeFetchPublicPage(homeContacts.contactPageUrl);
          if (contactResult.status < 400) {
            const subContacts = extractPublicContactsFromHtml(contactResult.html, contactResult.finalUrl);
            subContacts.emails.forEach((e) => emailSet.add(e));
            subContacts.phones.forEach((p) => phoneSet.add(p));
          }
        } catch {
          // Non-fatal if secondary contact page fails
        }
      }

      return res.json({
        websiteStatus: 'Website Found',
        reachable: true,
        finalUrl: homeResult.finalUrl,
        httpStatus: homeResult.status,
        emails: Array.from(emailSet),
        phones: Array.from(phoneSet),
        contactPageUrl: homeContacts.contactPageUrl,
        notes: `Verified HTTP ${homeResult.status} response from ${homeResult.finalUrl}.${
          emailSet.size > 0 ? ` Found ${emailSet.size} publicly listed email(s).` : ' No public email found on homepage/contact page.'
        }`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Website verification error.';
      return res.status(400).json({ error: message });
    }
  });

  // Gemini AI: Website Opportunity Analysis
  app.post('/api/ai/analyze-lead', aiLimiter, async (req, res) => {
    try {
      const business = req.body?.business;
      const requestedModel = typeof req.body?.model === 'string' ? req.body.model : 'gemini-4-hydrogen';
      const model = ALLOWED_AI_MODELS.has(requestedModel) ? requestedModel : 'gemini-4-hydrogen';

      if (!business || typeof business.name !== 'string' || typeof business.city !== 'string') {
        return res.status(400).json({ error: 'Valid business details are required for analysis.' });
      }

      const ai = getGeminiClient();
      const verifiedFactBlock = {
        name: String(business.name).slice(0, 160),
        category: String(business.category || 'Business').slice(0, 80),
        city: String(business.city).slice(0, 80),
        address: String(business.address || '').slice(0, 300),
        websiteStatus: String(business.websiteStatus || 'Needs Manual Verification'),
        websiteUrl: String(business.websiteUrl || ''),
        websiteCheckNotes: String(business.websiteCheckNotes || ''),
        hasPublicPhone: Boolean(business.phone),
        hasPublicEmail: Boolean(business.primaryEmail),
        rating: business.rating ?? null,
        userRatingCount: business.userRatingCount ?? null,
      };

      const response = await ai.models.generateContent({
        model,
        contents: `Analyze this Maharashtra business as a website development prospect based STRICTLY on the verified data provided:\n${JSON.stringify(
          verifiedFactBlock,
          null,
          2
        )}`,
        config: {
          systemInstruction:
            'You are a website development consultant advising a freelance web developer in Maharashtra, India. ' +
            'Analyze ONLY the verified data provided. NEVER claim to have visited the physical business, called them, or audited pages that were not checked. ' +
            'If websiteStatus is "No Website Listed" or "Website Unreachable", highlight the opportunity clearly without claiming false certainty about unverified channels. ' +
            'Return structured JSON scoring opportunity from 0 to 100 with practical, specific website recommendations tailored to Indian local businesses.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              opportunityScore: {
                type: Type.INTEGER,
                description: 'Website development opportunity score from 0 to 100.',
              },
              reasons: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 concise reasons explaining the score based only on verified data.',
              },
              websiteBenefits: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 concrete business benefits of having a modern website.',
              },
              suggestedWebsiteType: {
                type: Type.STRING,
                description: 'Best-fit website type for this business category.',
              },
              suggestedFeatures: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '4 to 6 specific website features (e.g., WhatsApp enquiry button, menu/catalog, Google Maps embed, booking form).',
              },
              customerBenefits: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 4 ways the website helps their local customers in Maharashtra.',
              },
              researchSummary: {
                type: Type.STRING,
                description: 'A factual 2-3 sentence summary of what is known and recommended next step.',
              },
            },
            required: [
              'opportunityScore',
              'reasons',
              'websiteBenefits',
              'suggestedWebsiteType',
              'suggestedFeatures',
              'customerBenefits',
              'researchSummary',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      const score = Math.min(100, Math.max(0, Math.round(Number(parsed.opportunityScore) || 0)));

      return res.json({
        opportunityScore: score,
        reasons: Array.isArray(parsed.reasons) ? parsed.reasons.slice(0, 10).map(String) : [],
        websiteBenefits: Array.isArray(parsed.websiteBenefits) ? parsed.websiteBenefits.slice(0, 10).map(String) : [],
        suggestedWebsiteType: String(parsed.suggestedWebsiteType || 'Business Website').slice(0, 160),
        suggestedFeatures: Array.isArray(parsed.suggestedFeatures) ? parsed.suggestedFeatures.slice(0, 10).map(String) : [],
        customerBenefits: Array.isArray(parsed.customerBenefits) ? parsed.customerBenefits.slice(0, 10).map(String) : [],
        researchSummary: String(parsed.researchSummary || '').slice(0, 2000),
        modelUsed: model,
      });
    } catch (error: any) {
      console.error('Gemini analyze-lead error:', error);
      const status = Number(error?.status) || 500;
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: error?.message || 'Failed to analyze business with Gemini.',
      });
    }
  });

  // Gemini AI: Personalized Email / Follow-up / Proposal Generator
  app.post('/api/ai/generate-email', aiLimiter, async (req, res) => {
    try {
      const business = req.body?.business;
      const analysis = req.body?.analysis || null;
      const settings = req.body?.settings || {};
      const emailType = ['initial', 'follow_up', 'proposal'].includes(req.body?.emailType)
        ? req.body.emailType
        : 'initial';
      const customNotes = typeof req.body?.customNotes === 'string' ? req.body.customNotes.slice(0, 600) : '';
      const requestedModel = typeof req.body?.model === 'string' ? req.body.model : settings?.aiModel || 'gemini-4-hydrogen';
      const model = ALLOWED_AI_MODELS.has(requestedModel) ? requestedModel : 'gemini-4-hydrogen';

      if (!business || typeof business.name !== 'string') {
        return res.status(400).json({ error: 'Business details are required to generate an email.' });
      }

      const ai = getGeminiClient();
      const contextPayload = {
        emailType,
        business: {
          name: String(business.name).slice(0, 160),
          category: String(business.category || 'Business').slice(0, 80),
          city: String(business.city || 'Maharashtra').slice(0, 80),
          websiteStatus: String(business.websiteStatus || 'Needs Manual Verification'),
          websiteUrl: String(business.websiteUrl || ''),
          rating: business.rating ?? null,
        },
        analysis: analysis
          ? {
              suggestedWebsiteType: analysis.suggestedWebsiteType,
              suggestedFeatures: Array.isArray(analysis.suggestedFeatures) ? analysis.suggestedFeatures.slice(0, 6) : [],
              websiteBenefits: Array.isArray(analysis.websiteBenefits) ? analysis.websiteBenefits.slice(0, 4) : [],
            }
          : null,
        developerProfile: {
          name: String(settings.name || '').slice(0, 160),
          businessName: String(settings.businessName || '').slice(0, 160),
          email: String(settings.email || '').slice(0, 160),
          phone: String(settings.phone || '').slice(0, 40),
          portfolioUrl: String(settings.portfolioUrl || '').slice(0, 500),
          websiteUrl: String(settings.websiteUrl || '').slice(0, 500),
          services: Array.isArray(settings.services) ? settings.services.slice(0, 12) : [],
          startingPrice: String(settings.startingPrice || '').slice(0, 80),
          preferredLanguage: String(settings.preferredLanguage || 'English'),
          preferredEmailTone: String(settings.preferredEmailTone || 'Friendly & Professional'),
        },
        customNotes,
      };

      const response = await ai.models.generateContent({
        model,
        contents: `Draft a personalized B2B outreach email using ONLY the verified business info and developer profile below:\n${JSON.stringify(
          contextPayload,
          null,
          2
        )}`,
        config: {
          systemInstruction:
            'You write concise, natural, respectful outreach emails for an independent website developer in Maharashtra, India. ' +
            'Strict honesty rules: ' +
            '1) NEVER invent portfolio links, past clients, years of experience, or prices that are not present in developerProfile. If startingPrice or portfolioUrl is empty, omit them naturally. ' +
            '2) NEVER claim to have visited the business or seen issues that were not verified. ' +
            '3) If websiteStatus is "No Website Listed", politely mention that you noticed they do not appear to have a website listed online yet. ' +
            '4) Follow structure: short natural Subject, professional greeting, verified personalization, clear value/features for their category, honest offer of services, gentle call to action to reply, sign-off with only the provided developer details, and a brief polite opt-out sentence at the bottom ("If you prefer not to receive emails from me, simply reply unsubscribe and I will remove your address."). ' +
            'For emailType "proposal", include a structured scope outline with 4-5 suggested deliverables. For "follow_up", keep it brief (under 110 words) and polite.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING, description: 'Short, natural, non-spammy subject line.' },
              body: { type: Type.STRING, description: 'Complete email body ready for human review.' },
            },
            required: ['subject', 'body'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '').trim());
      return res.json({
        subject: String(parsed.subject || '').slice(0, 240),
        body: String(parsed.body || '').slice(0, 8000),
        modelUsed: model,
      });
    } catch (error: any) {
      console.error('Gemini generate-email error:', error);
      const status = Number(error?.status) || 500;
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: error?.message || 'Failed to generate email with Gemini.',
      });
    }
  });

  // Gmail API: Send single explicitly approved email
  app.post('/api/gmail/send', gmailLimiter, async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Gmail authorization token is required. Please sign in with Google in Settings or the top bar.' });
      }
      const accessToken = authHeader.slice('Bearer '.length).trim();
      if (!accessToken) {
        return res.status(401).json({ error: 'Invalid authorization header.' });
      }

      const approvalConfirmed = req.body?.approvalConfirmed === true;
      const approvalId = typeof req.body?.approvalId === 'string' ? req.body.approvalId.trim() : '';
      const recipientEmail = typeof req.body?.recipientEmail === 'string' ? req.body.recipientEmail.trim() : '';
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
      const body = typeof req.body?.body === 'string' ? req.body.body : '';

      if (!approvalConfirmed || !approvalId) {
        return res.status(403).json({ error: 'Explicit user approval is required before sending any email.' });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(recipientEmail) || /[\r\n]/.test(recipientEmail)) {
        return res.status(400).json({ error: 'Valid recipient email address is required.' });
      }
      if (!subject || subject.length > 240) {
        return res.status(400).json({ error: 'Email subject is required (max 240 characters).' });
      }
      if (!body.trim() || body.length > 8000) {
        return res.status(400).json({ error: 'Email body is required (max 8000 characters).' });
      }

      const rawLines = [
        `To: ${sanitizeHeaderLine(recipientEmail)}`,
        `Subject: ${encodeMimeSubject(subject)}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: 8bit',
        '',
        body,
      ];
      const rawMessage = rawLines.join('\r\n');
      const encodedRaw = Buffer.from(rawMessage, 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      const gmailResponse = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: encodedRaw }),
      });

      const gmailData = await gmailResponse.json().catch(() => ({}));
      if (!gmailResponse.ok) {
        return res.status(gmailResponse.status).json({
          error:
            gmailData?.error?.message ||
            `Gmail API rejected the send request (${gmailResponse.status}). Please reconnect Google Sign-In with Gmail permission.`,
        });
      }

      return res.json({
        success: true,
        gmailMessageId: String(gmailData.id || ''),
        threadId: String(gmailData.threadId || ''),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to send email via Gmail.';
      return res.status(500).json({ error: message });
    }
  });

  app.use((req, res, next) => {
    if (
      req.path === '/manifest.webmanifest' ||
      req.path === '/sw.js' ||
      req.path === '/dev-sw.js' ||
      req.path === '/registerSW.js' ||
      req.path.endsWith('.png') ||
      req.path === '/icon.svg'
    ) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    next();
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const transportStart = 'const transport = normalizeModuleRunnerTransport((() => {';
        const transportEnd = 'let willUnload = false;';
        const startIdx = result.code.indexOf(transportStart);
        const endIdx = result.code.indexOf(transportEnd, startIdx);
        const patched =
          startIdx !== -1 && endIdx !== -1
            ? result.code.slice(0, startIdx) +
              'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\n' +
              result.code.slice(endIdx)
            : result.code;
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch {
        return next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Lead Hunter AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lead Hunter AI server:', err);
  process.exit(1);
});
