# Lead Hunter AI — Setup & Architecture Guide

## Overview
Lead Hunter AI is a private, single-user personal AI client-finding workspace built for a Maharashtra-based website developer. It discovers businesses via the Google Places API (New), accepts user-provided CSV imports, verifies business websites with SSRF protection, extracts publicly listed business emails, scores opportunities with Google Gemini, and requires explicit human approval before sending individual emails through Gmail.

## Architecture
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide icons, `@vis.gl/react-google-maps`
- **Backend Proxy (`server.ts`)**: Express server running on port 3000 with Vite middleware in development
  - `/api/places/search`: Server-side proxy to Google Places API (New) `places:searchText`
  - `/api/research/verify-website`: SSRF-hardened website availability check and public contact extraction
  - `/api/ai/analyze-lead`: Server-side `@google/genai` structured JSON website opportunity analysis
  - `/api/ai/generate-email`: Server-side `@google/genai` structured JSON outreach email generator
  - `/api/gmail/send`: Authenticated individual Gmail API sender requiring explicit approval metadata
- **Database & Auth**: Firebase Firestore & Google Sign-In (`firebase-applet-config.json`), protected by hardened single-owner `firestore.rules`.

## Environment Secrets
- `GEMINI_API_KEY`: Server-side Google Gemini API key
- `VITE_GOOGLE_MAPS_API_KEY`: Google Maps Platform API key (Places API New + Maps JS API)

## Compliance & Privacy Safeguards
- **Google Maps Platform**: Uses official Places API (New) with field masks and attribution IDs. Never scrapes HTML or caches bulk Maps content as a standalone directory.
- **No Fabricated Contacts**: Never guesses or invents email addresses; records source and verification status (`Verified`, `Found but unverified`, `Not found`, `Invalid`, `Opted out`).
- **Human-in-the-Loop Outreach**: Every email is saved as a draft, reviewed in the Email Approval Center, and requires an explicit approval confirmation before Gmail API dispatch.
- **Suppression List**: Opted-out addresses are stored in `suppressionList` and blocked from future sends.
