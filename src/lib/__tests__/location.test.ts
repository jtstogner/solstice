import { describe, expect, it, vi } from 'vitest';
import {
  fetchIpLocation,
  getStoredLocation,
  parseGeoJsResponse,
  parseIpWhoisResponse,
} from '../location';

describe('location resolver & parsers', () => {
  it('parses valid ipwho.is payloads and rejects failures or invalid coordinates', () => {
    const valid = parseIpWhoisResponse({
      success: true,
      city: 'Austin',
      region_code: 'TX',
      country_code: 'US',
      latitude: 30.2672,
      longitude: -97.7431,
      timezone: { id: 'America/Chicago' },
    });
    expect(valid).not.toBeNull();
    expect(valid?.name).toBe('Austin');
    expect(valid?.region).toBe('TX, US');
    expect(valid?.lat).toBeCloseTo(30.2672, 4);
    expect(valid?.lon).toBeCloseTo(-97.7431, 4);
    expect(valid?.timeZone).toBe('America/Chicago');

    expect(parseIpWhoisResponse({ success: false, message: 'reserved' })).toBeNull();
    expect(
      parseIpWhoisResponse({ success: true, latitude: 120, longitude: -97 })
    ).toBeNull();
  });

  it('parses valid geojs payloads with string coordinates and rejects malformed data', () => {
    const valid = parseGeoJsResponse({
      city: 'Seattle',
      region: 'Washington',
      country: 'United States',
      latitude: '47.6062',
      longitude: '-122.3321',
      timezone: 'America/Los_Angeles',
    });
    expect(valid).not.toBeNull();
    expect(valid?.name).toBe('Seattle');
    expect(valid?.region).toBe('Washington, United States');
    expect(valid?.lat).toBeCloseTo(47.6062, 4);
    expect(valid?.lon).toBeCloseTo(-122.3321, 4);
    expect(valid?.timeZone).toBe('America/Los_Angeles');

    expect(parseGeoJsResponse({ latitude: 'bad', longitude: '0' })).toBeNull();
    expect(parseGeoJsResponse(null)).toBeNull();
  });

  it('falls back from ipwho.is to geojs when primary returns HTTP 500', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('error', { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            city: 'Denver',
            region: 'Colorado',
            country: 'United States',
            latitude: '39.7392',
            longitude: '-104.9903',
            timezone: 'America/Denver',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const loc = await fetchIpLocation(mockFetch);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(loc?.name).toBe('Denver');
    expect(loc?.timeZone).toBe('America/Denver');
  });

  it('returns null safely when localStorage is unavailable', () => {
    expect(getStoredLocation()).toBeNull();
  });
});
