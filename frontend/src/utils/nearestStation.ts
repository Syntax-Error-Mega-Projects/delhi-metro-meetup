import { Station } from '../types';

export interface NearestStationResult {
  station: Station;
  distanceKm: number;
}

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function findNearestStation(
  stations: Station[],
  latitude: number,
  longitude: number
): NearestStationResult | null {
  let bestOperational: NearestStationResult | null = null;
  let bestAny: NearestStationResult | null = null;

  for (const st of stations) {
    if (typeof st.latitude !== 'number' || typeof st.longitude !== 'number') continue;
    const dist = haversineDistanceKm(latitude, longitude, st.latitude, st.longitude);
    if (!bestAny || dist < bestAny.distanceKm) {
      bestAny = { station: st, distanceKm: dist };
    }
    if (!st.is_under_construction && (!bestOperational || dist < bestOperational.distanceKm)) {
      bestOperational = { station: st, distanceKm: dist };
    }
  }

  // Prefer operational station unless an under-construction station is strictly much closer
  if (bestAny && bestOperational) {
    if (bestAny.station.is_under_construction && bestOperational.distanceKm - bestAny.distanceKm > 0.6) {
      return bestAny;
    }
    return bestOperational;
  }
  return bestAny;
}

export function detectNearestStationFromBrowser(stations: Station[]): Promise<NearestStationResult> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Location detection is not supported in this browser. Please choose a station manually.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const result = findNearestStation(stations, pos.coords.latitude, pos.coords.longitude);
        if (!result) {
          reject(new Error('Station coordinates are not loaded yet. Please pick a station manually.'));
          return;
        }
        resolve(result);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Allow location access or choose your nearest station manually.'));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('Current GPS location unavailable. Please select your nearest station manually.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location request timed out. Try again or choose your nearest station manually.'));
        } else {
          reject(new Error('Could not detect your location. Please select your nearest station manually.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}
