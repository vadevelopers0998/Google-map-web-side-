import React, { useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { parseCsvLeads, type ParsedCsvLead } from '../lib/csv.ts';
import { saveBusinessesBatch } from '../lib/firestoreStore.ts';
import {
  BUSINESS_CATEGORIES,
  MAHARASHTRA_CITIES,
  type BusinessLead,
  type PlacesCandidate,
} from '../types/domain.ts';

interface FindClientsViewProps {
  userId: string;
  existingLeads: BusinessLead[];
  onNotify: (type: 'success' | 'error', message: string) => void;
  onGoToLeads: () => void;
}

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

const PlacePinMarker: React.FC<{
  place: PlacesCandidate;
  isSelected: boolean;
  onToggleSelect: (placeId: string) => void;
}> = ({ place, isSelected, onToggleSelect }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  if (place.lat === null || place.lng === null) return null;

  const isOpportunity = place.websiteStatus === 'No Website Listed';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: place.lat, lng: place.lng }}
        onClick={() => setOpen(true)}
        title={place.name}
      >
        <Pin
          background={isSelected ? '#22C55E' : isOpportunity ? '#8B5CF6' : '#3B82F6'}
          borderColor={isSelected ? '#15803D' : '#0F172A'}
          glyphColor="#FFFFFF"
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)} maxWidth={260}>
          <div className="text-slate-900 space-y-1.5 p-1">
            <p className="font-semibold text-sm">{place.name}</p>
            <p className="text-xs text-slate-600">
              {place.category} · {place.websiteStatus}
            </p>
            {place.address && <p className="text-xs text-slate-600">{place.address}</p>}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onToggleSelect(place.placeId)}
                className="px-2.5 py-1 rounded bg-violet-600 text-white text-xs font-medium"
              >
                {isSelected ? 'Deselect' : 'Select Lead'}
              </button>
              {place.googleMapsUri && (
                <a
                  href={place.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 underline"
                >
                  Open Maps
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const FindClientsView: React.FC<FindClientsViewProps> = ({
  userId,
  existingLeads,
  onNotify,
  onGoToLeads,
}) => {
  const [mode, setMode] = useState<'places' | 'csv' | 'manual'>('places');

  // Search filters
  const [city, setCity] = useState<string>('Pune');
  const [customCity, setCustomCity] = useState<string>('');
  const [category, setCategory] = useState<string>('Restaurants');
  const [radiusKm, setRadiusKm] = useState<number>(15);
  const [maxResults, setMaxResults] = useState<number>(20);
  const [websiteFilter, setWebsiteFilter] = useState<'all' | 'no_website' | 'has_website'>('all');
  const [contactFilter, setContactFilter] = useState<'all' | 'has_phone'>('all');

  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<PlacesCandidate[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [showMap, setShowMap] = useState(true);

  // CSV state
  const [csvText, setCsvText] = useState('');
  const [parsedCsv, setParsedCsv] = useState<ParsedCsvLead[]>([]);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  // Manual entry state
  const [manualName, setManualName] = useState('');
  const [manualCategory, setManualCategory] = useState<string>('Restaurants');
  const [manualCity, setManualCity] = useState<string>('Pune');
  const [manualAddress, setManualAddress] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualWebsite, setManualWebsite] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const cityCenter = useMemo(() => {
    const found = MAHARASHTRA_CITIES.find((c) => c.name === city);
    return found ? { lat: found.lat, lng: found.lng } : { lat: 18.5204, lng: 73.8567 };
  }, [city]);

  const filteredCandidates = useMemo(() => {
    return candidates.filter((p) => {
      if (websiteFilter === 'no_website' && p.websiteStatus !== 'No Website Listed') return false;
      if (websiteFilter === 'has_website' && p.websiteStatus !== 'Website Found') return false;
      if (contactFilter === 'has_phone' && !p.phone) return false;
      return true;
    });
  }, [candidates, websiteFilter, contactFilter]);

  const selectedCount = useMemo(
    () => filteredCandidates.filter((p) => selectedIds[p.placeId]).length,
    [filteredCandidates, selectedIds]
  );

  const handleSearch = async (pageToken?: string) => {
    setSearchError(null);
    setSearching(true);
    try {
      const response = await fetch('/api/places/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city,
          customCity,
          category,
          radiusKm,
          maxResults,
          pageToken,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 429 || data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        throw new Error(data?.error || `Places search failed (${response.status})`);
      }

      const incoming: PlacesCandidate[] = Array.isArray(data.places) ? data.places : [];
      if (pageToken) {
        setCandidates((prev) => [...prev, ...incoming]);
      } else {
        setCandidates(incoming);
        const autoSelect: Record<string, boolean> = {};
        incoming.forEach((p) => {
          if (p.websiteStatus === 'No Website Listed') {
            autoSelect[p.placeId] = true;
          }
        });
        setSelectedIds(autoSelect);
      }
      setNextPageToken(data.nextPageToken || null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch places.';
      setSearchError(msg);
      onNotify('error', msg);
    } finally {
      setSearching(false);
    }
  };

  const handleClearFilters = () => {
    setCity('Pune');
    setCustomCity('');
    setCategory('Restaurants');
    setRadiusKm(15);
    setMaxResults(20);
    setWebsiteFilter('all');
    setContactFilter('all');
    setCandidates([]);
    setNextPageToken(null);
    setSelectedIds({});
    setSearchError(null);
  };

  const toggleSelect = (placeId: string) => {
    setSelectedIds((prev) => ({ ...prev, [placeId]: !prev[placeId] }));
  };

  const selectAllNoWebsite = () => {
    const next: Record<string, boolean> = {};
    filteredCandidates.forEach((p) => {
      if (p.websiteStatus === 'No Website Listed') {
        next[p.placeId] = true;
      }
    });
    setSelectedIds(next);
  };

  const handleSaveSelected = async () => {
    const toSave = filteredCandidates.filter((p) => selectedIds[p.placeId]);
    if (toSave.length === 0) {
      onNotify('error', 'Select at least one business to save to your workspace.');
      return;
    }
    setSaving(true);
    try {
      const result = await saveBusinessesBatch(
        userId,
        existingLeads,
        toSave.map((p) => ({
          name: p.name,
          category: p.category,
          city: p.city,
          address: p.address,
          phone: p.phone,
          websiteUrl: p.websiteUrl,
          websiteStatus: p.websiteStatus,
          placeId: p.placeId,
          googleMapsUri: p.googleMapsUri,
          discoverySource: 'Google Places',
          rating: p.rating,
          userRatingCount: p.userRatingCount,
        }))
      );
      onNotify(
        'success',
        `Saved ${result.savedCount} lead(s)${
          result.skippedDuplicates > 0 ? ` (${result.skippedDuplicates} duplicate skipped)` : ''
        }.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save leads.');
    } finally {
      setSaving(false);
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      onNotify('error', 'CSV file must be smaller than 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setCsvText(content);
      const parsed = parseCsvLeads(content);
      setParsedCsv(parsed.leads);
      setCsvErrors(parsed.errors);
    };
    reader.readAsText(file);
  };

  const handleParseCsvText = () => {
    const parsed = parseCsvLeads(csvText);
    setParsedCsv(parsed.leads);
    setCsvErrors(parsed.errors);
  };

  const handleImportCsvLeads = async () => {
    if (parsedCsv.length === 0) return;
    setImportingCsv(true);
    try {
      const result = await saveBusinessesBatch(
        userId,
        existingLeads,
        parsedCsv.map((l) => ({
          ...l,
          discoverySource: 'CSV Import',
        }))
      );
      onNotify(
        'success',
        `Imported ${result.savedCount} business(es) from CSV${
          result.skippedDuplicates > 0 ? ` (${result.skippedDuplicates} duplicate skipped)` : ''
        }.`
      );
      setParsedCsv([]);
      setCsvText('');
      setCsvErrors([]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to import CSV.');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleDownloadSampleCsv = () => {
    const sample =
      'name,category,city,address,phone,website,email,notes\n' +
      'Sahyadri Spice Kitchen,Restaurants,Pune,"FC Road, Shivajinagar, Pune",+912025530000,,,Good footfall on FC Road\n' +
      'Apex Dental Studio,Dental clinics,Nashik,"College Road, Nashik",+912532310000,https://example-clinic.in,info@example-clinic.in,Needs appointment booking page\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'maharashtra-leads-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) {
      onNotify('error', 'Business name is required.');
      return;
    }
    setSavingManual(true);
    try {
      const trimmedEmail = manualEmail.trim().toLowerCase();
      const result = await saveBusinessesBatch(userId, existingLeads, [
        {
          name: manualName.trim(),
          category: manualCategory,
          city: manualCity,
          address: manualAddress.trim(),
          phone: manualPhone.trim(),
          websiteUrl: manualWebsite.trim(),
          websiteStatus: manualWebsite.trim() ? 'Needs Manual Verification' : 'No Website Listed',
          primaryEmail: trimmedEmail,
          emailStatus: trimmedEmail ? 'Found but unverified' : 'Not found',
          notes: manualNotes.trim(),
          discoverySource: 'Manual Entry',
        },
      ]);
      if (result.savedCount === 0) {
        onNotify('error', 'A business with this name and city already exists in your leads.');
      } else {
        onNotify('success', 'Business lead added to your workspace.');
        setManualName('');
        setManualAddress('');
        setManualPhone('');
        setManualWebsite('');
        setManualEmail('');
        setManualNotes('');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save lead.');
    } finally {
      setSavingManual(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            Find Clients in Maharashtra
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Discover local businesses via Google Places API (New), import your own CSV lists, or add leads manually.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setMode('places')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'places'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            Google Places
          </button>
          <button
            type="button"
            onClick={() => setMode('csv')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'csv'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            CSV Import
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'manual'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            Manual Entry
          </button>
        </div>
      </div>

      {mode === 'places' && (
        <div className="space-y-6">
          {/* Search Controls Card */}
          <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Location (State)
                </label>
                <input
                  type="text"
                  value="Maharashtra, India"
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#94A3B8]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  {MAHARASHTRA_CITIES.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {city === 'Other Maharashtra cities' && (
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                    Enter City Name
                  </label>
                  <input
                    type="text"
                    value={customCity}
                    onChange={(e) => setCustomCity(e.target.value)}
                    placeholder="e.g. Ratnagiri, Jalgaon, Ahmednagar"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Business Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  {BUSINESS_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Search Radius
                </label>
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value={5}>5 km</option>
                  <option value={10}>10 km</option>
                  <option value={15}>15 km</option>
                  <option value={25}>25 km</option>
                  <option value={50}>50 km</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Max Results per Page
                </label>
                <select
                  value={maxResults}
                  onChange={(e) => setMaxResults(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value={5}>5 businesses</option>
                  <option value={10}>10 businesses</option>
                  <option value={15}>15 businesses</option>
                  <option value={20}>20 businesses</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Website Filter
                </label>
                <select
                  value={websiteFilter}
                  onChange={(e) =>
                    setWebsiteFilter(e.target.value as 'all' | 'no_website' | 'has_website')
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="all">All Results</option>
                  <option value="no_website">No Website Listed (Priority)</option>
                  <option value="has_website">Website Listed</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Contact Availability
                </label>
                <select
                  value={contactFilter}
                  onChange={(e) => setContactFilter(e.target.value as 'all' | 'has_phone')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="all">All Listings</option>
                  <option value="has_phone">Has Public Phone</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleSearch()}
                  disabled={searching}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-60 text-sm font-medium text-white transition-opacity"
                >
                  {searching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{searching ? 'Searching Places...' : 'Search Businesses'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="px-4 py-2.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-sm font-medium text-[#94A3B8] hover:text-[#F8FAFC] transition-colors"
                >
                  Clear Filters
                </button>
                <button
                  type="button"
                  onClick={() => setShowMap((v) => !v)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-800 text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] transition-colors"
                >
                  {showMap ? 'Hide Map' : 'Show Map'}
                </button>
              </div>

              {filteredCandidates.length > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={selectAllNoWebsite}
                    className="text-xs font-medium text-[#A78BFA] hover:text-white transition-colors"
                  >
                    Select No-Website Opportunities
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSelected}
                    disabled={saving || selectedCount === 0}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-sm font-medium text-slate-950 transition-colors"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>Save Results ({selectedCount})</span>
                  </button>
                </div>
              )}
            </div>

            {searchError && (
              <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-200">
                {searchError}
              </div>
            )}
          </div>

          {/* Interactive Google Map */}
          {showMap && MAPS_API_KEY && (
            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-800/80 flex items-center justify-between text-xs text-[#94A3B8]">
                <span>
                  Interactive Map · {city === 'Other Maharashtra cities' ? customCity || 'Maharashtra' : city}, Maharashtra
                </span>
                <span>Violet pins indicate businesses with no website listed</span>
              </div>
              <div className="w-full h-[360px]">
                <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    defaultCenter={cityCenter}
                    center={cityCenter}
                    defaultZoom={12}
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    style={{ width: '100%', height: '100%' }}
                  >
                    {filteredCandidates.map((place) => (
                      <PlacePinMarker
                        key={place.placeId}
                        place={place}
                        isSelected={Boolean(selectedIds[place.placeId])}
                        onToggleSelect={toggleSelect}
                      />
                    ))}
                  </GoogleMap>
                </APIProvider>
              </div>
            </div>
          )}

          {/* Discovered Results Table */}
          {filteredCandidates.length > 0 ? (
            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">
                    Discovered Businesses ({filteredCandidates.length})
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Businesses marked "No Website Listed" had no website URL in Google Places — verify before pitching.
                  </p>
                </div>
                {nextPageToken && (
                  <button
                    type="button"
                    onClick={() => handleSearch(nextPageToken)}
                    disabled={searching}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-[#F8FAFC] transition-colors"
                  >
                    {searching ? 'Loading...' : 'Load More Results'}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-[#94A3B8] font-medium">
                      <th className="py-2.5 pr-3 w-10">Save</th>
                      <th className="py-2.5 pr-3">Business</th>
                      <th className="py-2.5 pr-3">Address &amp; Phone</th>
                      <th className="py-2.5 pr-3">Website Status</th>
                      <th className="py-2.5 pr-3">Rating</th>
                      <th className="py-2.5 text-right">Maps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm">
                    {filteredCandidates.map((p) => {
                      const checked = Boolean(selectedIds[p.placeId]);
                      const alreadySaved = existingLeads.some(
                        (l) =>
                          (l.placeId && l.placeId === p.placeId) ||
                          (l.name.toLowerCase() === p.name.toLowerCase() &&
                            l.city.toLowerCase() === p.city.toLowerCase())
                      );
                      return (
                        <tr key={p.placeId} className="hover:bg-slate-800/25">
                          <td className="py-3 pr-3 align-top">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={alreadySaved}
                              onChange={() => toggleSelect(p.placeId)}
                              className="mt-1 h-4 w-4 rounded border-slate-700 bg-[#080B16] accent-[#8B5CF6]"
                            />
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <p className="font-medium text-[#F8FAFC]">{p.name}</p>
                            <p className="text-xs text-[#94A3B8] mt-0.5">
                              {p.category} · {p.city}
                              {alreadySaved && ' · Already saved'}
                            </p>
                          </td>
                          <td className="py-3 pr-3 align-top text-xs text-[#94A3B8] max-w-[260px]">
                            <p className="line-clamp-2">{p.address || '—'}</p>
                            {p.phone && (
                              <p className="font-mono tabular-nums text-[#F8FAFC] mt-0.5">
                                {p.phone}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3 align-top text-xs">
                            <span
                              className={
                                p.websiteStatus === 'No Website Listed'
                                  ? 'text-[#A78BFA] font-medium'
                                  : 'text-[#22C55E]'
                              }
                            >
                              {p.websiteStatus}
                            </span>
                            {p.websiteUrl && (
                              <a
                                href={p.websiteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-[11px] text-[#3B82F6] hover:underline mt-0.5 truncate max-w-[180px]"
                              >
                                <Globe className="w-3 h-3 shrink-0" />
                                <span className="truncate">{p.websiteUrl}</span>
                              </a>
                            )}
                          </td>
                          <td className="py-3 pr-3 align-top text-xs font-mono tabular-nums text-[#94A3B8]">
                            {p.rating !== null ? `${p.rating.toFixed(1)} (${p.userRatingCount ?? 0})` : '—'}
                          </td>
                          <td className="py-3 text-right align-top">
                            {p.googleMapsUri ? (
                              <a
                                href={p.googleMapsUri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-white"
                              >
                                <span>View</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-[#94A3B8] pt-2 border-t border-slate-800/70">
                Place discovery powered by Google Maps Platform. Save only relevant website-development opportunities you intend to research and review.
              </p>
            </div>
          ) : (
            !searching && (
              <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-8 text-center">
                <MapPin className="w-6 h-6 text-[#A78BFA] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#F8FAFC]">
                  Ready to discover Maharashtra businesses
                </p>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Choose a city and category above, then click Search Businesses to inspect live Google Places results.
                </p>
              </div>
            )
          )}
        </div>
      )}

      {mode === 'csv' && (
        <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Import User-Provided Business CSV
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Supported columns: name, category, city, address, phone, website, email, notes. Max 500 rows.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="px-3.5 py-2 rounded-xl border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800 transition-colors self-start"
            >
              Download CSV Template
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-[#F8FAFC] cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>Choose CSV File</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={handleParseCsvText}
              disabled={!csvText.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-sm font-medium text-white transition-colors"
            >
              Validate &amp; Preview Rows
            </button>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={6}
            placeholder="Or paste CSV content here (first row must be column headers)..."
            className="w-full px-3.5 py-3 rounded-xl bg-[#080B16] border border-slate-800 text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
          />

          {csvErrors.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-800/50 space-y-1">
              {csvErrors.slice(0, 6).map((err, idx) => (
                <p key={idx} className="text-xs text-amber-200">
                  {err}
                </p>
              ))}
            </div>
          )}

          {parsedCsv.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#F8FAFC]">
                  Ready to import {parsedCsv.length} validated lead(s)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setParsedCsv([])}
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-white"
                    aria-label="Clear preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleImportCsvLeads}
                    disabled={importingCsv}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-sm font-medium text-slate-950"
                  >
                    {importingCsv ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>Import to All Leads</span>
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[#94A3B8]">
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">City</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2">Website</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {parsedCsv.slice(0, 20).map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3 text-[#F8FAFC] font-medium">{row.name}</td>
                        <td className="py-2 pr-3 text-[#94A3B8]">{row.category}</td>
                        <td className="py-2 pr-3 text-[#94A3B8]">{row.city}</td>
                        <td className="py-2 pr-3 text-[#94A3B8]">{row.primaryEmail || 'Not found'}</td>
                        <td className="py-2 text-[#94A3B8]">{row.websiteUrl || 'No Website Listed'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {mode === 'manual' && (
        <form
          onSubmit={handleManualSave}
          className="bg-[#111827] border border-slate-800/80 rounded-2xl p-6 space-y-4 max-w-3xl"
        >
          <h2 className="text-base font-semibold text-[#F8FAFC]">Add Business Manually</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Business Name *
              </label>
              <input
                type="text"
                required
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="e.g. Deccan Heritage Hotel"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Category</label>
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              >
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">City</label>
              <select
                value={manualCity}
                onChange={(e) => setManualCity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              >
                {MAHARASHTRA_CITIES.filter((c) => c.name !== 'Other Maharashtra cities').map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Public Business Phone
              </label>
              <input
                type="text"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="+91 ..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Public Business Email
              </label>
              <input
                type="email"
                value={manualEmail}
                onChange={(e) => setManualEmail(e.target.value)}
                placeholder="contact@business.in"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Website URL (if listed)
              </label>
              <input
                type="url"
                value={manualWebsite}
                onChange={(e) => setManualWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Address</label>
              <input
                type="text"
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                placeholder="Street, locality, city"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Notes</label>
              <textarea
                rows={3}
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Context on why they may need a website..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={savingManual}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-sm font-medium text-white transition-colors"
            >
              {savingManual ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Save Business Lead</span>
            </button>
            <button
              type="button"
              onClick={onGoToLeads}
              className="px-4 py-2.5 rounded-xl text-sm text-[#94A3B8] hover:text-white"
            >
              View All Leads
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
