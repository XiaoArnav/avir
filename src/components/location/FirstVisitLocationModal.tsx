'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Navigation,
  Search,
  Globe2,
  X,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { GeocodedLocation, PREDEFINED_INDIAN_CITIES } from '@/services/telemetry-service';
import { WORLD_METROS } from '@/services/world-telemetry-service';
import { LocationSelectionSource } from '@/domain/types';
import { createGpsFallbackLocation } from './gps-location-fallback';
import { useAccessibleDialog } from '@/components/ui/AccessibleDialog';

export interface FirstVisitLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCity: (location: GeocodedLocation, source?: LocationSelectionSource) => void;
  onOpenSearchPicker?: () => void;
}

export function FirstVisitLocationModal({
  isOpen,
  onClose,
  onSelectCity,
}: FirstVisitLocationModalProps) {
  const [geoStatus, setGeoStatus] = useState<'idle' | 'requesting' | 'denied' | 'error' | 'success'>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [, setIsSearchActive] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const gpsRequestGenRef = useRef(0);
  const gpsAbortControllerRef = useRef<AbortController | null>(null);
  const gpsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const invalidatePendingGps = useCallback(() => {
    gpsRequestGenRef.current += 1;
    if (gpsAbortControllerRef.current) {
      try {
        gpsAbortControllerRef.current.abort();
      } catch {
        // Ignore already-aborted controller
      }
      gpsAbortControllerRef.current = null;
    }
    if (gpsTimerRef.current !== null) {
      clearTimeout(gpsTimerRef.current);
      gpsTimerRef.current = null;
    }
  }, []);

  // Explore without Location (Default Example City) — reused by X dismiss button and Escape key
  const handleExploreWithoutLocation = useCallback(() => {
    invalidatePendingGps();
    try {
      localStorage.setItem('avir_location_onboarded_v1', 'true');
    } catch {}
    // Clearly marked as Example City (Delhi-NCR)
    onSelectCity(PREDEFINED_INDIAN_CITIES[0]);
    onClose();
  }, [invalidatePendingGps, onClose, onSelectCity]);

  useAccessibleDialog({
    isOpen,
    onClose: handleExploreWithoutLocation,
    dialogRef,
  });

  useEffect(() => {
    if (!isOpen) {
      invalidatePendingGps();
      setGeoStatus('idle');
      setErrorMessage('');
    }
  }, [isOpen, invalidatePendingGps]);

  useEffect(() => {
    return () => {
      invalidatePendingGps();
    };
  }, [invalidatePendingGps]);

  if (!isOpen) return null;

  // 1. Explicit User-Initiated Geolocation Request
  const handleRequestGeolocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('error');
      setErrorMessage('Geolocation is not supported by your browser.');
      return;
    }

    invalidatePendingGps();
    const requestGen = gpsRequestGenRef.current;
    const controller = new AbortController();
    gpsAbortControllerRef.current = controller;

    setGeoStatus('requesting');
    setErrorMessage('');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (gpsRequestGenRef.current !== requestGen) return;
        try {
          const lat = Number(pos.coords.latitude.toFixed(3));
          const lon = Number(pos.coords.longitude.toFixed(3));

          // Call secure, cached reverse geocoding API route
          let detectedLocation = createGpsFallbackLocation(lat, lon);

          try {
            const res = await fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`, {
              signal: controller.signal,
            });
            if (gpsRequestGenRef.current !== requestGen) return;
            if (res.ok) {
              const data = await res.json();
              if (gpsRequestGenRef.current !== requestGen) return;
              if (data?.name) {
                detectedLocation = {
                  id: data.id ?? detectedLocation.id,
                  name: data.name,
                  admin1: data.admin1,
                  country: data.country ?? detectedLocation.country,
                  countryCode: data.countryCode ?? detectedLocation.countryCode,
                  latitude: data.latitude ?? lat,
                  longitude: data.longitude ?? lon,
                };
              }
            }
          } catch {
            if (gpsRequestGenRef.current !== requestGen) return;
            // Falls back to coarse coordinates gracefully
          }

          if (gpsRequestGenRef.current !== requestGen) return;

          setGeoStatus('success');
          try {
            // Respect user privacy: Do NOT automatically persist raw GPS coordinates across sessions.
            // Mark onboarding as complete; ephemeral GPS stays session-scoped in memory.
            localStorage.setItem('avir_location_onboarded_v1', 'true');
          } catch {}

          gpsTimerRef.current = setTimeout(() => {
            gpsTimerRef.current = null;
            if (gpsRequestGenRef.current !== requestGen) return;
            onSelectCity(detectedLocation, 'ephemeral_gps');
            onClose();
          }, 400);
        } catch {
          if (gpsRequestGenRef.current !== requestGen) return;
          setGeoStatus('error');
          setErrorMessage('Failed to resolve coordinates. Please choose a city below.');
        }
      },
      (err) => {
        if (gpsRequestGenRef.current !== requestGen) return;
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus('denied');
          setErrorMessage('Location permission was denied. You can search for your city below.');
        } else {
          setGeoStatus('error');
          setErrorMessage('Could not determine your location. Please choose a city below.');
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000, // 5 minutes cache
      }
    );
  };

  // 2. Explicit Manual City Selection (Predefined Indian or World Metro)
  const handleManualCitySelect = (location: GeocodedLocation) => {
    invalidatePendingGps();
    try {
      localStorage.setItem('avir_location_onboarded_v1', 'true');
      localStorage.setItem('avir_selected_city_v1', JSON.stringify(location));
    } catch {}
    onSelectCity(location, 'manual_predefined');
    onClose();
  };

  // Filter cities for inline search
  const filteredIndian = searchQuery.trim()
    ? PREDEFINED_INDIAN_CITIES.filter((c) =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : PREDEFINED_INDIAN_CITIES.slice(0, 6);

  const filteredWorld = searchQuery.trim()
    ? WORLD_METROS.filter((c) =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : WORLD_METROS.slice(0, 4);

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-dialog-title"
        tabIndex={-1}
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-stone-900/95 dark:bg-[#060b18]/95 border border-stone-200/20 dark:border-sky-500/30 p-5 sm:p-6 shadow-2xl text-white focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-sky-400 font-bold uppercase tracking-wider telemetry-mono">
              <Globe2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span>Avir Earth Intelligence</span>
            </div>
            <h2 id="location-dialog-title" className="text-xl font-black text-white mt-1">
              Explore the air around you.
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Connect to real-time atmospheric telemetry and high-resolution planetary modeling.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExploreWithoutLocation}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible-ring cursor-pointer"
            aria-label="Dismiss location selection"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Options Stack */}
        <div className="space-y-3 my-5">
          {/* Option 1: Use Current Location */}
          <button
            type="button"
            onClick={handleRequestGeolocation}
            disabled={geoStatus === 'requesting'}
            className="w-full flex items-center gap-3.5 p-3.5 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-left transition-all focus-visible-ring cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 flex items-center justify-center text-sky-400 shrink-0">
              {geoStatus === 'requesting' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : geoStatus === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              ) : (
                <Navigation className="w-5 h-5 transition-transform group-hover:scale-110" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>Use my current location</span>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-sky-500/30 text-sky-200 telemetry-mono">
                  GPS
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Permission requested only upon selection. Never continuously tracked.
              </p>
            </div>
          </button>

          {/* Feedback messages for geolocation */}
          {geoStatus === 'denied' && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {geoStatus === 'error' && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Option 2: Search for a City */}
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-2 mb-2">
              <Search className="w-4 h-4 text-slate-300" aria-hidden="true" />
              <label
                htmlFor="first-visit-city-search"
                className="text-xs font-bold text-white uppercase tracking-wider telemetry-mono"
              >
                Search for a City
              </label>
            </div>

            <div className="relative">
              <input
                id="first-visit-city-search"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchActive(true);
                }}
                placeholder="Search Delhi, Mumbai, Bengaluru, Tokyo..."
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-sky-400 focus-visible-ring"
              />
            </div>

            {/* Quick City Chips */}
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {filteredIndian.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => handleManualCitySelect(city)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-sky-500 hover:text-black transition-colors focus-visible-ring cursor-pointer"
                >
                  {city.name}
                </button>
              ))}
              {filteredWorld.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() =>
                    handleManualCitySelect({
                      id: city.id,
                      name: city.name,
                      country: city.country,
                      countryCode: city.countryCode,
                      latitude: city.latitude,
                      longitude: city.longitude,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-950/60 border border-sky-500/20 text-sky-200 hover:bg-sky-500 hover:text-black transition-colors focus-visible-ring cursor-pointer"
                >
                  {city.name} ({city.countryCode})
                </button>
              ))}
            </div>
          </div>

          {/* Option 3: Explore Without Location */}
          <button
            type="button"
            onClick={handleExploreWithoutLocation}
            className="w-full flex items-center justify-between gap-2 p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 hover:text-white transition-colors focus-visible-ring cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-slate-300" aria-hidden="true" />
              <span>Explore without location</span>
            </div>
            <span className="text-[11px] text-slate-300 telemetry-mono">
              Loads Delhi-NCR (Example)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
