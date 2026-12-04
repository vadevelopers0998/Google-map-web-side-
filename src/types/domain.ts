export enum NavSection {
  OVERVIEW = 'overview',
  FIND_CLIENTS = 'find-clients',
  ALL_LEADS = 'all-leads',
  LEAD_DETAILS = 'lead-details',
  AI_EMAIL_STUDIO = 'ai-email-studio',
  EMAIL_APPROVALS = 'email-approvals',
  CONTACTED = 'contacted',
  INTERESTED = 'interested',
  SETTINGS = 'settings',
}

export type WebsiteStatus =
  | 'Website Found'
  | 'No Website Listed'
  | 'Website Unreachable'
  | 'Needs Manual Verification';

export type EmailStatus =
  | 'Verified'
  | 'Found but unverified'
  | 'Not found'
  | 'Invalid'
  | 'Opted out';

export type LeadStatus =
  | 'New'
  | 'Qualified'
  | 'Contacted'
  | 'Interested'
  | 'Not Interested'
  | 'Archived';

export type DiscoverySource = 'Google Places' | 'CSV Import' | 'Manual Entry';

export type EmailType = 'initial' | 'follow_up' | 'proposal';

export type DraftStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'sent';

export type ReplyStatus =
  | 'No Reply'
  | 'Replied'
  | 'Interested'
  | 'Declined'
  | 'Bounced';

export type FollowUpStatus = 'None' | 'Drafted' | 'Sent';

export type ClientPipelineStatus =
  | 'New enquiry'
  | 'Interested'
  | 'Discussion'
  | 'Proposal sent'
  | 'Negotiation'
  | 'Won'
  | 'Lost';

export const MAHARASHTRA_CITIES: { name: string; lat: number; lng: number }[] = [
  { name: 'Pune', lat: 18.5204, lng: 73.8567 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Pimpri-Chinchwad', lat: 18.6298, lng: 73.7997 },
  { name: 'Nashik', lat: 19.9975, lng: 73.7898 },
  { name: 'Nagpur', lat: 21.1458, lng: 79.0882 },
  { name: 'Thane', lat: 19.2183, lng: 72.9781 },
  { name: 'Kolhapur', lat: 16.705, lng: 74.2433 },
  { name: 'Solapur', lat: 17.6599, lng: 75.9064 },
  { name: 'Satara', lat: 17.6805, lng: 74.0183 },
  { name: 'Sangli', lat: 16.8524, lng: 74.5815 },
  { name: 'Chhatrapati Sambhajinagar', lat: 19.8762, lng: 75.3433 },
  { name: 'Other Maharashtra cities', lat: 19.7515, lng: 75.7139 },
];

export const BUSINESS_CATEGORIES = [
  'Restaurants',
  'Cafes',
  'Hotels',
  'Resorts',
  'Salons',
  'Beauty parlours',
  'Dental clinics',
  'Hospitals',
  'Doctors',
  'Real estate agencies',
  'Builders',
  'Construction companies',
  'Coaching classes',
  'Schools',
  'Colleges',
  'Gyms',
  'Automobile businesses',
  'Travel agencies',
  'Event planners',
  'Interior designers',
  'Retail shops',
  'Professional services',
  'Other businesses',
] as const;

export const WEBSITE_SERVICE_OPTIONS = [
  'Business websites',
  'Restaurant websites',
  'Portfolio websites',
  'Landing pages',
  'E-commerce websites',
  'Booking websites',
  'WordPress websites',
  'Custom Next.js websites',
] as const;

export const AI_MODEL_OPTIONS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fast)' },
] as const;

export const FIELD_LIMITS = {
  NAME_MAX: 160,
  CATEGORY_MAX: 80,
  CITY_MAX: 80,
  ADDRESS_MAX: 300,
  PHONE_MAX: 40,
  URL_MAX: 500,
  EMAIL_MAX: 160,
  NOTES_MAX: 2000,
  SUBJECT_MAX: 240,
  BODY_MAX: 8000,
  SERVICES_MAX_ITEMS: 20,
  ARRAY_MAX_ITEMS: 15,
} as const;

export interface UserSettings {
  ownerId: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  portfolioUrl: string;
  websiteUrl: string;
  services: string[];
  startingPrice: string;
  preferredLanguage: string;
  preferredEmailTone: string;
  aiModel: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessLead {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  city: string;
  address: string;
  phone: string;
  websiteUrl: string;
  websiteStatus: WebsiteStatus;
  websiteCheckNotes: string;
  placeId: string;
  googleMapsUri: string;
  discoverySource: DiscoverySource;
  leadStatus: LeadStatus;
  notes: string;
  aiOpportunityScore: number | null;
  emailStatus: EmailStatus;
  primaryEmail: string;
  rating: number | null;
  userRatingCount: number | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessContact {
  id: string;
  ownerId: string;
  businessId: string;
  businessName: string;
  contactPerson: string;
  email: string;
  phone: string;
  contactPageUrl: string;
  source: string;
  verificationStatus: EmailStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeadAnalysis {
  id: string;
  ownerId: string;
  businessId: string;
  opportunityScore: number;
  reasons: string[];
  websiteBenefits: string[];
  suggestedWebsiteType: string;
  suggestedFeatures: string[];
  customerBenefits: string[];
  researchSummary: string;
  modelUsed: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailDraft {
  id: string;
  ownerId: string;
  businessId: string;
  businessName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  emailType: EmailType;
  status: DraftStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailApproval {
  id: string;
  ownerId: string;
  draftId: string;
  businessId: string;
  businessName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  approvalStatus: 'approved' | 'rejected';
  approvedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailLog {
  id: string;
  ownerId: string;
  draftId: string;
  approvalId: string;
  businessId: string;
  businessName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  gmailMessageId: string;
  sendResult: 'sent' | 'failed';
  errorMessage: string;
  replyStatus: ReplyStatus;
  followUpStatus: FollowUpStatus;
  sentAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SuppressionEntry {
  id: string;
  ownerId: string;
  email: string;
  businessName: string;
  reason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InterestedClient {
  id: string;
  ownerId: string;
  businessId: string;
  businessName: string;
  contactPerson: string;
  email: string;
  phone: string;
  projectType: string;
  estimatedValue: string;
  notes: string;
  nextAction: string;
  clientStatus: ClientPipelineStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityItem {
  id: string;
  ownerId: string;
  type:
    | 'discovery'
    | 'csv_import'
    | 'website_check'
    | 'ai_analysis'
    | 'email_draft'
    | 'email_approved'
    | 'email_sent'
    | 'email_rejected'
    | 'lead_updated'
    | 'suppression_added';
  title: string;
  description: string;
  businessId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlacesCandidate {
  placeId: string;
  name: string;
  category: string;
  city: string;
  address: string;
  phone: string;
  websiteUrl: string;
  websiteStatus: WebsiteStatus;
  googleMapsUri: string;
  rating: number | null;
  userRatingCount: number | null;
  lat: number | null;
  lng: number | null;
}
