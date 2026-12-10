import { MeetupRoomMember, ProgressivePlan, Station, TrackSegment } from '../types';
import { findNearestStation, haversineDistanceKm } from './nearestStation';
import { estimateMetroRideMinutes } from './localRouting';

export interface MemberLiveTelemetry {
  clientId: string;
  memberName: string;
  mode: 'approaching' | 'travelling' | 'arrived' | 'static';
  nearestStation: Station | null;
  distanceKm: number | null;
  approachMinutes: number;
  metroMinutesLeft: number | null;
  totalMinutesLeft: number | null;
  headline: string;
  mapLabel: string;
  mapCoords: { x: number; y: number; tetherToStation?: Station } | null;
}

/**
 * Estimates walking / feeder time (minutes) to reach the nearest metro gate.
 */
export function estimateApproachMinutes(distanceKm: number): number {
  if (distanceKm <= 0.15) return 0;
  if (distanceKm <= 0.75) {
    // Walking speed ~5 km/h (~12 min/km)
    return Math.max(1, Math.round(distanceKm * 12));
  }
  // E-rickshaw / cab urban feeder ~14 km/h (~4.3 min/km)
  return Math.max(3, Math.min(90, Math.round(distanceKm * 4.3)));
}

/**
 * Projects real geographic (lat, lng) onto the schematic SVG map (map_x, map_y).
 * When near or between stations along a corridor, interpolates cleanly along edges;
 * when 0.5-15 km off-corridor, places the live marker outside the nearest station in
 * its real geographic bearing with a crisp dashed tether.
 */
export function projectGeoToSchematic(
  lat: number,
  lng: number,
  stations: Station[],
  edges: TrackSegment[]
): { x: number; y: number; tetherToStation?: Station } | null {
  const nearest = findNearestStation(stations, lat, lng);
  if (!nearest) return null;
  const s1 = nearest.station;
  if (s1.map_x == null || s1.map_y == null || s1.latitude == null || s1.longitude == null) {
    return null;
  }

  // If practically at the station platform/gate, snap directly onto the station pin
  if (nearest.distanceKm <= 0.22) {
    return { x: s1.map_x, y: s1.map_y };
  }

  const byId = new Map<string, Station>();
  for (const st of stations) byId.set(st.id, st);

  // Collect valid connected neighbors of s1 to derive local geo -> schematic pixel vectors
  const neighborStations: Station[] = [];
  for (const e of edges) {
    const nId =
      e.source_station_id === s1.id
        ? e.target_station_id
        : e.target_station_id === s1.id
        ? e.source_station_id
        : null;
    if (!nId) continue;
    const nb = byId.get(nId);
    if (
      nb &&
      nb.map_x != null &&
      nb.map_y != null &&
      nb.latitude != null &&
      nb.longitude != null &&
      !neighborStations.some((x) => x.id === nb.id)
    ) {
      neighborStations.push(nb);
    }
  }

  // Check if user is right along segment [s1 -> nb] (travelling between metro stations)
  for (const nb of neighborStations) {
    const dLat = nb.latitude! - s1.latitude!;
    const dLng = nb.longitude! - s1.longitude!;
    const lenSq = dLat * dLat + dLng * dLng;
    if (lenSq < 1e-8) continue;
    const t = ((lat - s1.latitude!) * dLat + (lng - s1.longitude!) * dLng) / lenSq;
    if (t >= 0.08 && t <= 0.92) {
      // Distance perpendicular from segment
      const projLat = s1.latitude! + t * dLat;
      const projLng = s1.longitude! + t * dLng;
      const perpKm = haversineDistanceKm(lat, lng, projLat, projLng);
      if (perpKm <= 0.65) {
        return {
          x: s1.map_x + t * (nb.map_x! - s1.map_x),
          y: s1.map_y + t * (nb.map_y! - s1.map_y),
        };
      }
    }
  }

  // Otherwise user is outside s1 (e.g. "2.0 km from Uttam Nagar West"):
  // Compute bearing vector relative to geographic North -> schematic screen space
  const dLatKm = (lat - s1.latitude!) * 111.0;
  const dLngKm = (lng - s1.longitude!) * 111.0 * Math.cos((s1.latitude! * Math.PI) / 180);
  const magKm = Math.hypot(dLatKm, dLngKm);
  if (magKm < 0.05) return { x: s1.map_x, y: s1.map_y };

  // Estimate local px-per-km scale using neighbors, defaulting to 14 px/km capped at 18..54 px offset
  let avgPxPerKm = 14;
  const scales: number[] = [];
  for (const nb of neighborStations) {
    const geoKm = haversineDistanceKm(s1.latitude!, s1.longitude!, nb.latitude!, nb.longitude!);
    const pxDist = Math.hypot(nb.map_x! - s1.map_x, nb.map_y! - s1.map_y);
    if (geoKm > 0.25 && pxDist > 2) {
      scales.push(pxDist / geoKm);
    }
  }
  if (scales.length > 0) {
    avgPxPerKm = Math.max(8, Math.min(24, scales.reduce((a, b) => a + b, 0) / scales.length));
  }

  const pxOffsetMag = Math.min(54, Math.max(16, magKm * avgPxPerKm));
  const ux = dLngKm / magKm;
  const uy = -dLatKm / magKm; // SVG Y grows downward while latitude grows northward

  return {
    x: s1.map_x + ux * pxOffsetMag,
    y: s1.map_y + uy * pxOffsetMag,
    tetherToStation: s1,
  };
}

/**
 * Automatically derives member distance, current station (if travelling on metro),
 * and remaining arrival ETA without prompting the user for manual status toggles.
 */
export function computeMemberLiveTelemetry(
  member: MeetupRoomMember,
  destinationStationId: string,
  activePlan: ProgressivePlan | null,
  stations: Station[],
  edges: TrackSegment[],
  includeUnderConstruction = true
): MemberLiveTelemetry {
  const firstName = (member.member_name || 'Member').split(' ')[0];
  const byId = new Map<string, Station>();
  for (const s of stations) byId.set(s.id, s);

  // If no live GPS coordinates recorded yet, fall back cleanly to declared origin station
  if (member.latitude == null || member.longitude == null) {
    const originSt = byId.get(member.origin_station_id) || null;
    const planItin = activePlan?.person_itineraries.find(
      (p) => p.friend_name.trim().toLowerCase() === member.member_name.trim().toLowerCase()
    );
    const rideMin =
      planItin?.total_ride_time_min ??
      (originSt && destinationStationId
        ? estimateMetroRideMinutes(originSt.id, destinationStationId, includeUnderConstruction)
        : null);
    const buf = member.reach_buffer_min || 0;
    const totalLeft = rideMin !== null ? Math.round(rideMin + buf) : null;
    const stName = originSt?.name || 'Station pending';
    return {
      clientId: member.client_id,
      memberName: member.member_name,
      mode: 'static',
      nearestStation: originSt,
      distanceKm: null,
      approachMinutes: buf,
      metroMinutesLeft: rideMin,
      totalMinutesLeft: totalLeft,
      headline: totalLeft !== null ? `${stName} • ~${totalLeft}m trip` : stName,
      mapLabel: totalLeft !== null ? `${firstName} • ${totalLeft}m` : firstName,
      mapCoords: null,
    };
  }

  const nearest = findNearestStation(stations, member.latitude, member.longitude);
  if (!nearest) {
    return {
      clientId: member.client_id,
      memberName: member.member_name,
      mode: 'static',
      nearestStation: null,
      distanceKm: null,
      approachMinutes: 0,
      metroMinutesLeft: null,
      totalMinutesLeft: null,
      headline: 'GPS signal acquired',
      mapLabel: firstName,
      mapCoords: null,
    };
  }

  const destSt = destinationStationId ? byId.get(destinationStationId) : null;
  if (destSt && destSt.latitude != null && destSt.longitude != null) {
    const distToDestKm = haversineDistanceKm(
      member.latitude,
      member.longitude,
      destSt.latitude,
      destSt.longitude
    );
    if (distToDestKm <= 0.32) {
      return {
        clientId: member.client_id,
        memberName: member.member_name,
        mode: 'arrived',
        nearestStation: destSt,
        distanceKm: Math.round(distToDestKm * 10) / 10,
        approachMinutes: 0,
        metroMinutesLeft: 0,
        totalMinutesLeft: 0,
        headline: `Arrived at ${destSt.name}`,
        mapLabel: `${firstName} • Arrived`,
        mapCoords:
          destSt.map_x != null && destSt.map_y != null
            ? { x: destSt.map_x, y: destSt.map_y }
            : null,
      };
    }
  }

  const dKm = Math.round(nearest.distanceKm * 10) / 10;
  const metroLeft = destinationStationId
    ? estimateMetroRideMinutes(nearest.station.id, destinationStationId, includeUnderConstruction)
    : null;
  const mapCoords = projectGeoToSchematic(member.latitude, member.longitude, stations, edges);

  // Within ~450m of a station/track -> rider is on/entering the Metro network!
  if (nearest.distanceKm <= 0.45) {
    const timeStr = metroLeft !== null ? `${Math.round(metroLeft)}m left` : 'On Metro';
    return {
      clientId: member.client_id,
      memberName: member.member_name,
      mode: 'travelling',
      nearestStation: nearest.station,
      distanceKm: dKm,
      approachMinutes: 0,
      metroMinutesLeft: metroLeft,
      totalMinutesLeft: metroLeft !== null ? Math.round(metroLeft) : null,
      headline: `At ${nearest.station.name} • ${timeStr}`,
      mapLabel: `${firstName} @ ${nearest.station.name}${metroLeft !== null ? ` (${Math.round(metroLeft)}m)` : ''}`,
      mapCoords,
    };
  }

  // Outside station (e.g. "2.0 km from Uttam Nagar West")
  const approachMin = estimateApproachMinutes(nearest.distanceKm);
  const totalLeft = metroLeft !== null ? Math.round(approachMin + metroLeft) : approachMin;
  const distLabel = `${dKm.toFixed(1)} km from ${nearest.station.name}`;

  return {
    clientId: member.client_id,
    memberName: member.member_name,
    mode: 'approaching',
    nearestStation: nearest.station,
    distanceKm: dKm,
    approachMinutes: approachMin,
    metroMinutesLeft: metroLeft,
    totalMinutesLeft: totalLeft,
    headline:
      metroLeft !== null
        ? `${distLabel} • ~${totalLeft}m left (${approachMin}m to gate + ${Math.round(metroLeft)}m ride)`
        : `${distLabel} • ~${approachMin}m to station`,
    mapLabel: `${firstName} • ${dKm.toFixed(1)} km (${totalLeft}m left)`,
    mapCoords,
  };
}
