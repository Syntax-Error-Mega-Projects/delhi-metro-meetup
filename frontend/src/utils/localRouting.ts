import metroRaw from '../data/metroData.json';
import {
  AnalyzeRequest,
  BreakdownRequest,
  FriendInput,
  FriendLegBreakdown,
  LegDetail,
  MeetupBreakdownResponse,
  MeetupOption,
  MergeEvent,
  PersonProgressiveItinerary,
  ProgressivePlan,
  ProgressivePlanRequest,
  RouteEdgeLeg,
  Station,
  SuggestDestinationsRequest,
  SuggestedDestinationOption,
  TrackSegment,
} from '../types';

const TRANSFER_PENALTY_MIN = 5.0;
const WALKWAY_LINE = 'Walkway';

const STATIC_STATIONS: Station[] = metroRaw.stations as Station[];
const STATIC_EDGES: TrackSegment[] = metroRaw.edges as TrackSegment[];

type AdjEdge = { to: string; line: string; time: number };
type AdjGraph = Map<string, AdjEdge[]>;

class MinHeap<T> {
  private data: Array<{ key: number; val: T }> = [];

  get size(): number {
    return this.data.length;
  }

  push(key: number, val: T): void {
    this.data.push({ key, val });
    let idx = this.data.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.data[parent].key <= this.data[idx].key) break;
      const tmp = this.data[parent];
      this.data[parent] = this.data[idx];
      this.data[idx] = tmp;
      idx = parent;
    }
  }

  pop(): { key: number; val: T } | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      let idx = 0;
      const n = this.data.length;
      while (true) {
        let smallest = idx;
        const left = idx * 2 + 1;
        const right = idx * 2 + 2;
        if (left < n && this.data[left].key < this.data[smallest].key) smallest = left;
        if (right < n && this.data[right].key < this.data[smallest].key) smallest = right;
        if (smallest === idx) break;
        const tmp = this.data[idx];
        this.data[idx] = this.data[smallest];
        this.data[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

export function getStaticStations(): Station[] {
  return [...STATIC_STATIONS].sort((a, b) => a.name.localeCompare(b.name));
}

export function getStaticEdges(): TrackSegment[] {
  return STATIC_EDGES;
}

function getStationsMap(): Map<string, Station> {
  const m = new Map<string, Station>();
  for (const s of STATIC_STATIONS) m.set(s.id, s);
  return m;
}

function buildAdjGraph(includeUnderConstruction: boolean): AdjGraph {
  const adj: AdjGraph = new Map();
  const seen = new Set<string>();
  for (const e of STATIC_EDGES) {
    if (!includeUnderConstruction && e.is_under_construction) continue;
    const pairs: Array<[string, string]> = [
      [e.source_station_id, e.target_station_id],
      [e.target_station_id, e.source_station_id],
    ];
    for (const [u, v] of pairs) {
      const k = `${u}__${v}__${e.line}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (!adj.has(u)) adj.set(u, []);
      adj.get(u)!.push({ to: v, line: e.line, time: e.travel_time_min });
    }
  }
  return adj;
}

function stepTransition(currLine: string | null, edgeLine: string): { penalty: number; nextLine: string | null } {
  if (edgeLine === WALKWAY_LINE) {
    return { penalty: 0.0, nextLine: currLine === null ? null : WALKWAY_LINE };
  }
  if (currLine === null || currLine === edgeLine) {
    return { penalty: 0.0, nextLine: edgeLine };
  }
  return { penalty: TRANSFER_PENALTY_MIN, nextLine: edgeLine };
}

function dijkstraAllCosts(originId: string, adj: AdjGraph): Map<string, number> {
  const pq = new MinHeap<{ st: string; line: string | null }>();
  const stateDist = new Map<string, number>();
  const bestStation = new Map<string, number>();

  pq.push(0.0, { st: originId, line: null });
  stateDist.set(`${originId}__NULL`, 0.0);
  bestStation.set(originId, 0.0);

  while (pq.size > 0) {
    const item = pq.pop()!;
    const cost = item.key;
    const { st: u, line: currLine } = item.val;
    const uKey = `${u}__${currLine ?? 'NULL'}`;
    if (cost > (stateDist.get(uKey) ?? Infinity)) continue;

    for (const edge of adj.get(u) ?? []) {
      const { penalty, nextLine } = stepTransition(currLine, edge.line);
      const newCost = cost + edge.time + penalty;
      const vKey = `${edge.to}__${nextLine ?? 'NULL'}`;
      if (newCost < (stateDist.get(vKey) ?? Infinity)) {
        stateDist.set(vKey, newCost);
        if (newCost < (bestStation.get(edge.to) ?? Infinity)) {
          bestStation.set(edge.to, newCost);
        }
        pq.push(newCost, { st: edge.to, line: nextLine });
      }
    }
  }

  return bestStation;
}

function dijkstraShortestPath(
  originId: string,
  targetId: string,
  stationsMap: Map<string, Station>,
  adj: AdjGraph
): LegDetail | null {
  const originSt = stationsMap.get(originId);
  const targetSt = stationsMap.get(targetId);
  if (!originSt || !targetSt) return null;

  if (originId === targetId) {
    return {
      from_station_id: originId,
      from_station_name: originSt.name,
      to_station_id: targetId,
      to_station_name: targetSt.name,
      path_stations: [originSt],
      lines_used: [],
      travel_time_min: 0.0,
      num_stations: 1,
      interchanges: [],
    };
  }

  const pq = new MinHeap<string>();
  const dist = new Map<string, number>();
  const parent = new Map<string, string | null>();
  const startKey = `${originId}__NULL`;
  pq.push(0.0, startKey);
  dist.set(startKey, 0.0);
  parent.set(startKey, null);

  let bestState: string | null = null;
  let bestCost = 0;

  while (pq.size > 0) {
    const item = pq.pop()!;
    const cost = item.key;
    const state = item.val;
    if (cost > (dist.get(state) ?? Infinity)) continue;

    const sep = state.lastIndexOf('__');
    const u = state.slice(0, sep);
    const lineRaw = state.slice(sep + 2);
    const currLine = lineRaw === 'NULL' ? null : lineRaw;

    if (u === targetId) {
      bestState = state;
      bestCost = cost;
      break;
    }

    for (const edge of adj.get(u) ?? []) {
      const { penalty, nextLine } = stepTransition(currLine, edge.line);
      const newCost = cost + edge.time + penalty;
      const nextState = `${edge.to}__${nextLine ?? 'NULL'}`;
      if (newCost < (dist.get(nextState) ?? Infinity)) {
        dist.set(nextState, newCost);
        parent.set(nextState, state);
        pq.push(newCost, nextState);
      }
    }
  }

  if (!bestState) return null;

  const revPath: Array<{ stId: string; line: string | null }> = [];
  let cur: string | null = bestState;
  while (cur !== null) {
    const sep = cur.lastIndexOf('__');
    const stId = cur.slice(0, sep);
    const lineRaw = cur.slice(sep + 2);
    revPath.push({ stId, line: lineRaw === 'NULL' ? null : lineRaw });
    cur = parent.get(cur) ?? null;
  }
  const fullPath = revPath.reverse();

  const pathStations = fullPath.map((p) => stationsMap.get(p.stId)!);
  const linesUsed: string[] = [];
  const interchanges: string[] = [];

  for (let i = 1; i < fullPath.length; i++) {
    const prev = fullPath[i - 1];
    const curr = fullPath[i];

    if (curr.line && curr.line !== WALKWAY_LINE) {
      if (linesUsed.length === 0 || linesUsed[linesUsed.length - 1] !== curr.line) {
        linesUsed.push(curr.line);
      }
    }

    if (prev.line !== null && curr.line !== null && prev.line !== curr.line) {
      if (curr.line === WALKWAY_LINE) continue;
      if (prev.line === WALKWAY_LINE && i >= 2) {
        const walkFrom = stationsMap.get(fullPath[i - 2].stId)!.name;
        const walkTo = stationsMap.get(prev.stId)!.name;
        interchanges.push(`${walkFrom} ↔ ${walkTo} (Walkway)`);
      } else {
        interchanges.push(stationsMap.get(prev.stId)!.name);
      }
    }
  }

  return {
    from_station_id: originId,
    from_station_name: originSt.name,
    to_station_id: targetId,
    to_station_name: targetSt.name,
    path_stations: pathStations,
    lines_used: linesUsed,
    travel_time_min: Math.round(bestCost * 10) / 10,
    num_stations: pathStations.length,
    interchanges,
  };
}

function getStationLines(st: Station, adj: AdjGraph): string[] {
  const set = new Set<string>();
  if (st.line) {
    for (const p of st.line.replace(/\//g, ',').split(',')) {
      const trimmed = p.trim();
      if (trimmed && trimmed !== WALKWAY_LINE) set.add(trimmed);
    }
  }
  for (const e of adj.get(st.id) ?? []) {
    if (e.line && e.line !== WALKWAY_LINE) set.add(e.line);
  }
  return Array.from(set).sort();
}

function validateInputs(
  friends: FriendInput[],
  destinationId: string,
  stationsMap: Map<string, Station>
): void {
  if (!friends || friends.length < 2) {
    throw new Error('At least 2 members are required.');
  }
  if (!stationsMap.has(destinationId)) {
    throw new Error(`Destination station '${destinationId}' not found.`);
  }
  for (const f of friends) {
    if (!stationsMap.has(f.origin_station_id)) {
      throw new Error(`Origin station '${f.origin_station_id}' not found.`);
    }
    if (f.origin_station_id === destinationId) {
      throw new Error(`Origin station for '${f.name}' cannot match destination station.`);
    }
  }
}

export function analyzeMeetupLocal(req: AnalyzeRequest): MeetupOption[] {
  const stationsMap = getStationsMap();
  validateInputs(req.friends, req.destination_station_id, stationsMap);

  const anyUc =
    Boolean(stationsMap.get(req.destination_station_id)?.is_under_construction) ||
    req.friends.some((f) => Boolean(stationsMap.get(f.origin_station_id)?.is_under_construction));
  const useUc = anyUc ? true : Boolean(req.include_under_construction);

  const adj = buildAdjGraph(useUc);
  const friendCosts = req.friends.map((f) => dijkstraAllCosts(f.origin_station_id, adj));
  const destCosts = dijkstraAllCosts(req.destination_station_id, adj);
  const maxResults = req.max_results ?? 5;

  const regular: MeetupOption[] = [];
  const fallback: MeetupOption[] = [];

  for (const [mId, stM] of stationsMap.entries()) {
    if (!useUc && stM.is_under_construction) continue;

    const leg1Raw = friendCosts.map((fc) => fc.get(mId));
    if (leg1Raw.some((v) => v === undefined)) continue;

    const leg2Cost = destCosts.get(mId);
    if (leg2Cost === undefined) continue;

    const leg1Times = (leg1Raw as number[]).map((c) => Math.round(c * 10) / 10);
    const leg2Time = Math.round(leg2Cost * 10) / 10;

    let isBacktrack = false;
    for (let i = 0; i < req.friends.length; i++) {
      const direct = friendCosts[i].get(req.destination_station_id);
      if (direct !== undefined && direct > 0 && leg1Times[i] + leg2Time > 2.5 * direct) {
        isBacktrack = true;
        break;
      }
    }

    const totalGroup = Math.round(leg1Times.reduce((a, b) => a + b, 0) * 10) / 10;
    const maxT = Math.round(Math.max(...leg1Times) * 10) / 10;
    const minT = Math.round(Math.min(...leg1Times) * 10) / 10;
    const spread = Math.round((maxT - minT) * 10) / 10;
    const bonus = stM.is_interchange ? 5.0 : 0.0;
    const score = Math.round((totalGroup + 1.5 * spread - bonus) * 10) / 10;

    const opt: MeetupOption = {
      meetup_station_id: mId,
      meetup_station_name: stM.name,
      is_interchange: stM.is_interchange,
      lines: getStationLines(stM, adj),
      total_group_travel_time_min: totalGroup,
      max_travel_time_min: maxT,
      min_travel_time_min: minT,
      wait_time_spread_min: spread,
      score,
      is_hub_fallback: isBacktrack,
    };

    if (isBacktrack) fallback.push(opt);
    else regular.push(opt);
  }

  regular.sort((a, b) => a.score - b.score);
  if (regular.length >= maxResults) return regular.slice(0, maxResults);
  fallback.sort((a, b) => a.score - b.score);
  return [...regular, ...fallback.slice(0, maxResults - regular.length)];
}

export function fetchMeetupBreakdownLocal(req: BreakdownRequest): MeetupBreakdownResponse {
  const stationsMap = getStationsMap();
  validateInputs(req.friends, req.destination_station_id, stationsMap);
  if (!stationsMap.has(req.selected_meetup_station_id)) {
    throw new Error(`Meetup station '${req.selected_meetup_station_id}' not found.`);
  }

  const anyUc =
    Boolean(stationsMap.get(req.destination_station_id)?.is_under_construction) ||
    Boolean(stationsMap.get(req.selected_meetup_station_id)?.is_under_construction) ||
    req.friends.some((f) => Boolean(stationsMap.get(f.origin_station_id)?.is_under_construction));
  const useUc = anyUc ? true : Boolean(req.include_under_construction);

  const adj = buildAdjGraph(useUc);
  const meetupSt = stationsMap.get(req.selected_meetup_station_id)!;
  const destSt = stationsMap.get(req.destination_station_id)!;

  const leg2Shared = dijkstraShortestPath(
    req.selected_meetup_station_id,
    req.destination_station_id,
    stationsMap,
    adj
  );
  if (!leg2Shared) throw new Error('Route not found to destination.');

  const breakdowns: FriendLegBreakdown[] = [];
  const leg1Times: number[] = [];

  for (const f of req.friends) {
    const originSt = stationsMap.get(f.origin_station_id)!;
    const leg1 = dijkstraShortestPath(
      f.origin_station_id,
      req.selected_meetup_station_id,
      stationsMap,
      adj
    );
    if (!leg1) throw new Error(`Path not found for ${f.name}`);
    leg1Times.push(leg1.travel_time_min);
    breakdowns.push({
      friend_name: f.name,
      origin_station_id: f.origin_station_id,
      origin_station_name: originSt.name,
      leg1,
      leg2: leg2Shared,
      total_travel_time_min: Math.round((leg1.travel_time_min + leg2Shared.travel_time_min) * 10) / 10,
      arrival_offset_min: 0.0,
    });
  }

  const minLeg1 = Math.min(...leg1Times);
  const maxLeg1 = Math.max(...leg1Times);
  for (const fb of breakdowns) {
    fb.arrival_offset_min = Math.round((fb.leg1.travel_time_min - minLeg1) * 10) / 10;
  }

  const firstFriend = breakdowns.find((b) => b.leg1.travel_time_min === minLeg1)!.friend_name;
  const lastFriend = breakdowns.find((b) => b.leg1.travel_time_min === maxLeg1)!.friend_name;

  return {
    meetup_station: meetupSt,
    destination_station: destSt,
    group_summary: {
      meetup_station_id: req.selected_meetup_station_id,
      meetup_station_name: meetupSt.name,
      destination_station_id: req.destination_station_id,
      destination_station_name: destSt.name,
      total_group_travel_time_min: Math.round(leg1Times.reduce((a, b) => a + b, 0) * 10) / 10,
      max_friend_leg1_time_min: Math.round(maxLeg1 * 10) / 10,
      min_friend_leg1_time_min: Math.round(minLeg1 * 10) / 10,
      wait_time_spread_min: Math.round((maxLeg1 - minLeg1) * 10) / 10,
      first_to_arrive_friend: firstFriend,
      last_to_arrive_friend: lastFriend,
    },
    friends_breakdown: breakdowns,
  };
}

// =============================================================================
// PROGRESSIVE EN-ROUTE MERGE-TREE PLANNER (MIRRORS backend/graph.py EXACTLY)
// =============================================================================

interface RawTreeNode {
  station: string;
  mask: number;
  leafIdx?: number;
  children: RawTreeNode[];
}

function groupEdgeFactor(size: number): number {
  if (size <= 1) return 1.0;
  if (size === 2) return 0.72;
  if (size === 3) return 0.58;
  return 0.50;
}

function popcount(n: number): number {
  let c = 0;
  let x = n;
  while (x > 0) {
    c += x & 1;
    x >>= 1;
  }
  return c;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function collectCandidates(
  friends: FriendInput[],
  destinationId: string,
  friendCosts: Array<Map<string, number>>,
  destCosts: Map<string, number>,
  stationsMap: Map<string, Station>,
  adj: AdjGraph,
  includeUc: boolean
): string[] {
  const mustInclude = new Set<string>([destinationId]);
  for (const f of friends) {
    mustInclude.add(f.origin_station_id);
    const directLeg = dijkstraShortestPath(f.origin_station_id, destinationId, stationsMap, adj);
    if (directLeg) {
      for (const ps of directLeg.path_stations) {
        if (ps.is_interchange || ps.id === f.origin_station_id || ps.id === destinationId) {
          mustInclude.add(ps.id);
        }
      }
    }
  }

  const scoredExtra: Array<{ h: number; id: string }> = [];
  for (const [stId, st] of stationsMap.entries()) {
    if (mustInclude.has(stId)) continue;
    if (!includeUc && st.is_under_construction) continue;
    const dDest = destCosts.get(stId);
    if (dDest === undefined) continue;

    const detours: number[] = [];
    for (const fc of friendCosts) {
      const dO = fc.get(stId);
      const dDir = fc.get(destinationId);
      if (dO !== undefined && dDir !== undefined) {
        detours.push(Math.max(0, dO + dDest - dDir));
      }
    }
    if (detours.length < 2) continue;
    detours.sort((a, b) => a - b);
    const h = detours[0] + detours[1] + (st.is_interchange ? -4.0 : 0.0);
    if (detours[0] <= 12.0 || st.is_interchange) {
      scoredExtra.push({ h, id: stId });
    }
  }

  scoredExtra.sort((a, b) => a.h - b.h);
  const candidates = Array.from(mustInclude);
  for (const item of scoredExtra) {
    if (candidates.length >= 48) break;
    candidates.push(item.id);
  }
  candidates.sort((a, b) => (destCosts.get(b) ?? 0) - (destCosts.get(a) ?? 0));
  return candidates;
}

type DPAction =
  | { kind: 'LEAF'; idx: number; st: string }
  | { kind: 'MERGE'; sub1: number; sub2: number; st: string }
  | { kind: 'MOVE'; prevU: string; mask: number; st: string };

function solveProgressiveDP(
  friends: FriendInput[],
  destinationId: string,
  candidates: string[],
  friendCosts: Array<Map<string, number>>,
  destCosts: Map<string, number>,
  distMap: Map<string, Map<string, number>>,
  bannedMergeStations?: Set<string>
): { score: number; root: RawTreeNode } | null {
  const k = friends.length;
  const allMask = (1 << k) - 1;
  const banned = bannedMergeStations ?? new Set<string>();
  const detourWeight = 2.6;

  const dp: Array<Map<string, number>> = Array.from({ length: 1 << k }, () => new Map());
  const action: Array<Map<string, DPAction>> = Array.from({ length: 1 << k }, () => new Map());

  for (let i = 0; i < k; i++) {
    const mask = 1 << i;
    const directT = friendCosts[i].get(destinationId);
    if (directT === undefined) return null;
    const maxDetour = Math.max(9.0, 0.3 * directT);

    for (const u of candidates) {
      const dIu = friendCosts[i].get(u);
      const dUd = destCosts.get(u);
      if (dIu === undefined || dUd === undefined) continue;
      const det = Math.max(0, dIu + dUd - directT);
      if (u !== friends[i].origin_station_id && u !== destinationId && det > maxDetour) continue;
      dp[mask].set(u, dIu + detourWeight * det);
      action[mask].set(u, { kind: 'LEAF', idx: i, st: u });
    }
  }

  for (const u of candidates) {
    const dUd = destCosts.get(u) ?? Infinity;
    if (!banned.has(u)) {
      for (let mask = 1; mask <= allMask; mask++) {
        if (popcount(mask) < 2) continue;
        let bestCost = dp[mask].get(u) ?? Infinity;
        let bestAct = action[mask].get(u);

        let sub1 = (mask - 1) & mask;
        while (sub1 > 0) {
          const sub2 = mask ^ sub1;
          if (sub1 < sub2) {
            const c1 = dp[sub1].get(u) ?? Infinity;
            const c2 = dp[sub2].get(u) ?? Infinity;
            if (c1 < Infinity && c2 < Infinity) {
              let candCost = c1 + c2;
              if (u === destinationId && mask === allMask) candCost += 0.6;
              if (candCost < bestCost) {
                bestCost = candCost;
                bestAct = { kind: 'MERGE', sub1, sub2, st: u };
              }
            }
          }
          sub1 = (sub1 - 1) & mask;
        }
        if (bestAct) {
          dp[mask].set(u, bestCost);
          action[mask].set(u, bestAct);
        }
      }
    }

    if (u === destinationId) continue;
    for (let mask = 1; mask <= allMask; mask++) {
      const m = popcount(mask);
      if (m < 2) continue;
      const cU = dp[mask].get(u) ?? Infinity;
      if (cU >= Infinity) continue;
      const factor = groupEdgeFactor(m);

      for (const v of candidates) {
        const dVd = destCosts.get(v) ?? Infinity;
        if (dVd >= dUd - 0.01) continue;
        const dUv = distMap.get(u)?.get(v);
        if (dUv === undefined) continue;
        const edgeDet = Math.max(0, dUv + dVd - dUd);
        if (v !== destinationId && edgeDet > 7.0) continue;
        const moveCost = cU + factor * dUv + detourWeight * m * edgeDet;
        if (moveCost < (dp[mask].get(v) ?? Infinity)) {
          dp[mask].set(v, moveCost);
          action[mask].set(v, { kind: 'MOVE', prevU: u, mask, st: v });
        }
      }
    }
  }

  const finalScore = dp[allMask].get(destinationId) ?? Infinity;
  if (finalScore >= Infinity) return null;

  const buildTree = (mask: number, st: string): RawTreeNode => {
    const act = action[mask].get(st)!;
    if (act.kind === 'LEAF') {
      const origId = friends[act.idx].origin_station_id;
      const leaf: RawTreeNode = { station: origId, mask, leafIdx: act.idx, children: [] };
      if (origId === st) return leaf;
      return { station: st, mask, children: [leaf] };
    }
    if (act.kind === 'MOVE') {
      const child = buildTree(mask, act.prevU);
      if (child.leafIdx === undefined && child.children.length === 1) {
        return { station: st, mask, children: child.children };
      }
      return { station: st, mask, children: [child] };
    }
    const c1 = buildTree(act.sub1, st);
    const c2 = buildTree(act.sub2, st);

    const flatten = (node: RawTreeNode): RawTreeNode[] => {
      if (node.station === st && node.leafIdx === undefined) {
        return node.children.flatMap(flatten);
      }
      return [node];
    };

    return { station: st, mask, children: [...flatten(c1), ...flatten(c2)] };
  };

  return { score: finalScore, root: buildTree(allMask, destinationId) };
}

function solveProgressiveGreedy(
  friends: FriendInput[],
  destinationId: string,
  candidates: string[],
  friendCosts: Array<Map<string, number>>,
  destCosts: Map<string, number>,
  distMap: Map<string, Map<string, number>>
): { score: number; root: RawTreeNode } | null {
  let groups = friends.map((f, i) => ({
    station: f.origin_station_id,
    mask: 1 << i,
    members: [i],
    node: { station: f.origin_station_id, mask: 1 << i, leafIdx: i, children: [] } as RawTreeNode,
  }));

  let totalScore = 0;
  while (groups.length > 1) {
    let best: { i: number; j: number; mSt: string; cost: number } | null = null;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const g1 = groups[i];
        const g2 = groups[j];
        const d1d = destCosts.get(g1.station) ?? Infinity;
        const d2d = destCosts.get(g2.station) ?? Infinity;
        const m1 = g1.members.length;
        const m2 = g2.members.length;
        for (const mSt of candidates) {
          const dmd = destCosts.get(mSt) ?? Infinity;
          if (mSt !== destinationId && (dmd > d1d + 0.01 || dmd > d2d + 0.01)) continue;
          const c1 =
            m1 === 1 && g1.station === friends[g1.members[0]].origin_station_id
              ? friendCosts[g1.members[0]].get(mSt)
              : distMap.get(g1.station)?.get(mSt);
          const c2 =
            m2 === 1 && g2.station === friends[g2.members[0]].origin_station_id
              ? friendCosts[g2.members[0]].get(mSt)
              : distMap.get(g2.station)?.get(mSt);
          if (c1 === undefined || c2 === undefined) continue;
          const det1 = Math.max(0, c1 + dmd - d1d);
          const det2 = Math.max(0, c2 + dmd - d2d);
          const cost =
            groupEdgeFactor(m1) * c1 +
            groupEdgeFactor(m2) * c2 +
            2.6 * (m1 * det1 + m2 * det2) -
            0.25 * (m1 + m2) * dmd;
          if (!best || cost < best.cost) best = { i, j, mSt, cost };
        }
      }
    }
    if (!best) return null;
    const { i, j, mSt, cost } = best;
    const g1 = groups[i];
    const g2 = groups[j];
    totalScore += cost;

    const flatten = (node: RawTreeNode): RawTreeNode[] => {
      if (node.station === mSt && node.leafIdx === undefined && node.children.length >= 2) {
        return node.children.flatMap(flatten);
      }
      return [node];
    };

    const mergedMembers = [...g1.members, ...g2.members].sort((a, b) => a - b);
    const mergedMask = g1.mask | g2.mask;
    const newNode: RawTreeNode = {
      station: mSt,
      mask: mergedMask,
      children: [...flatten(g1.node), ...flatten(g2.node)],
    };
    groups = groups.filter((_, idx) => idx !== i && idx !== j);
    groups.push({ station: mSt, mask: mergedMask, members: mergedMembers, node: newNode });
  }

  let root = groups[0].node;
  if (root.station !== destinationId) {
    root = { station: destinationId, mask: root.mask, children: [root] };
  }
  return { score: totalScore, root };
}

function materializeProgressivePlan(
  planRank: number,
  rawTree: { score: number; root: RawTreeNode },
  friends: FriendInput[],
  destinationId: string,
  friendCosts: Array<Map<string, number>>,
  stationsMap: Map<string, Station>,
  adj: AdjGraph
): ProgressivePlan | null {
  const routeLegs: RouteEdgeLeg[] = [];
  const rawEvents: Array<{
    station: Station;
    eventType: string;
    arrivingGroups: string[][];
    combinedIndices: number[];
    atClockMin: number;
    waitSpreadMin: number;
  }> = [];
  const personLegChains: Map<number, RouteEdgeLeg[]> = new Map(friends.map((_, i) => [i, []]));
  const personFirstJoin = new Map<number, string>();

  const maskToIndices = (mask: number): number[] =>
    friends.map((_, i) => i).filter((i) => ((mask >> i) & 1) === 1);

  const processNode = (
    node: RawTreeNode
  ): { clock: number; indices: number[]; lines: Map<number, string | null> } => {
    const stId = node.station;
    const stObj = stationsMap.get(stId)!;

    if (node.leafIdx !== undefined) {
      const buf = Math.max(0, Number(friends[node.leafIdx]?.reach_buffer_min || 0));
      return { clock: buf, indices: [node.leafIdx], lines: new Map([[node.leafIdx, null]]) };
    }

    if (node.children.length === 1) {
      const ch = node.children[0];
      const res = processNode(ch);
      if (ch.station === stId) return res;

      const leg = dijkstraShortestPath(ch.station, stId, stationsMap, adj);
      if (!leg) throw new Error(`Missing path ${ch.station} -> ${stId}`);

      const firstOut = leg.lines_used[0] ?? null;
      const lastOut = leg.lines_used[leg.lines_used.length - 1] ?? null;
      const hasTransfer =
        firstOut !== null && Array.from(res.lines.values()).some((ln) => ln !== null && ln !== firstOut);
      const depClock = round1(res.clock + (hasTransfer ? TRANSFER_PENALTY_MIN : 0));
      const arrClock = round1(depClock + leg.travel_time_min);
      const names = res.indices.map((i) => friends[i].name);

      const edgeLeg: RouteEdgeLeg = {
        member_names: names,
        member_indices: res.indices,
        from_station_id: ch.station,
        from_station_name: stationsMap.get(ch.station)!.name,
        to_station_id: stId,
        to_station_name: stObj.name,
        path_stations: leg.path_stations,
        lines_used: leg.lines_used,
        travel_time_min: leg.travel_time_min,
        departure_clock_min: depClock,
        arrival_clock_min: arrClock,
      };
      routeLegs.push(edgeLeg);
      for (const i of res.indices) personLegChains.get(i)!.push(edgeLeg);

      if (stId === destinationId) {
        rawEvents.push({
          station: stObj,
          eventType: 'ARRIVE',
          arrivingGroups: [names],
          combinedIndices: res.indices,
          atClockMin: arrClock,
          waitSpreadMin: 0,
        });
      }
      return {
        clock: arrClock,
        indices: res.indices,
        lines: new Map(res.indices.map((i) => [i, lastOut])),
      };
    }

    const arrTimes: number[] = [];
    const arrGroups: string[][] = [];
    const arrGroupIndices: number[][] = [];
    const pendingLegs: Array<{ indices: number[]; fromId: string; leg: LegDetail; depClock: number }> = [];
    const combinedLines = new Map<number, string | null>();

    for (const ch of node.children) {
      const res = processNode(ch);
      if (ch.station === stId) {
        arrTimes.push(res.clock);
        arrGroups.push(res.indices.map((i) => friends[i].name));
        arrGroupIndices.push(res.indices);
        res.lines.forEach((v, k) => combinedLines.set(k, v));
        for (const i of res.indices) {
          if (!personFirstJoin.has(i)) personFirstJoin.set(i, stId);
        }
      } else {
        const leg = dijkstraShortestPath(ch.station, stId, stationsMap, adj);
        if (!leg) throw new Error(`Missing path ${ch.station} -> ${stId}`);
        const firstOut = leg.lines_used[0] ?? null;
        const lastOut = leg.lines_used[leg.lines_used.length - 1] ?? null;
        const hasTransfer =
          firstOut !== null && Array.from(res.lines.values()).some((ln) => ln !== null && ln !== firstOut);
        const depClock = round1(res.clock + (hasTransfer ? TRANSFER_PENALTY_MIN : 0));
        const arrClock = round1(depClock + leg.travel_time_min);
        arrTimes.push(arrClock);
        arrGroups.push(res.indices.map((i) => friends[i].name));
        arrGroupIndices.push(res.indices);
        pendingLegs.push({ indices: res.indices, fromId: ch.station, leg, depClock });
        for (const i of res.indices) {
          combinedLines.set(i, lastOut);
          if (!personFirstJoin.has(i)) personFirstJoin.set(i, stId);
        }
      }
    }

    const mergeClock = round1(Math.max(...arrTimes));
    const movingTimes = arrTimes.filter(
      (t, idxG) =>
        arrGroupIndices[idxG].length > 1 || node.children[idxG].station !== stId || t > 0
    );
    const spread =
      movingTimes.length >= 2 ? round1(Math.max(...movingTimes) - Math.min(...movingTimes)) : 0;

    for (const p of pendingLegs) {
      const edgeLeg: RouteEdgeLeg = {
        member_names: p.indices.map((i) => friends[i].name),
        member_indices: p.indices,
        from_station_id: p.fromId,
        from_station_name: stationsMap.get(p.fromId)!.name,
        to_station_id: stId,
        to_station_name: stObj.name,
        path_stations: p.leg.path_stations,
        lines_used: p.leg.lines_used,
        travel_time_min: p.leg.travel_time_min,
        departure_clock_min: p.depClock,
        arrival_clock_min: round1(p.depClock + p.leg.travel_time_min),
      };
      routeLegs.push(edgeLeg);
      for (const i of p.indices) personLegChains.get(i)!.push(edgeLeg);
    }

    const combinedIndices = maskToIndices(node.mask).sort((a, b) => a - b);
    const hasPriorSub = arrGroups.some((g) => g.length >= 2);
    const evType = stId === destinationId ? 'ARRIVE' : hasPriorSub ? 'JOIN' : 'MEET';

    rawEvents.push({
      station: stObj,
      eventType: evType,
      arrivingGroups: arrGroups,
      combinedIndices,
      atClockMin: mergeClock,
      waitSpreadMin: spread,
    });

    return { clock: mergeClock, indices: combinedIndices, lines: combinedLines };
  };

  const { clock: totalArrivalClock } = processNode(rawTree.root);

  for (const ev of rawEvents) {
    if (ev.eventType === 'ARRIVE') continue;
    const evKey = [...ev.combinedIndices].sort((a, b) => a - b).join(',');
    for (const rl of routeLegs) {
      if (
        rl.from_station_id === ev.station.id &&
        [...rl.member_indices].sort((a, b) => a - b).join(',') === evKey
      ) {
        ev.atClockMin = rl.departure_clock_min;
        break;
      }
    }
  }

  rawEvents.sort((a, b) => {
    if (a.atClockMin !== b.atClockMin) return a.atClockMin - b.atClockMin;
    return (a.eventType === 'ARRIVE' ? 1 : 0) - (b.eventType === 'ARRIVE' ? 1 : 0);
  });

  const fmtNames = (names: string[]): string => {
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} & ${names[1]}`;
    return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  };

  const mergeEvents: MergeEvent[] = [];
  const headlineParts: string[] = [];

  rawEvents.forEach((ev, idx) => {
    const combinedNames = ev.combinedIndices.map((i) => friends[i].name);
    let desc = '';
    if (ev.eventType === 'ARRIVE') {
      if (ev.arrivingGroups.length >= 2) {
        const joiners = ev.arrivingGroups.filter((g) => g.length === 1).flat();
        const existing = ev.arrivingGroups.filter((g) => g.length >= 2);
        if (existing.length > 0 && joiners.length > 0) {
          desc = `${fmtNames(joiners)} join${joiners.length === 1 ? 's' : ''} at ${ev.station.name} (Destination)`;
          headlineParts.push(desc);
        } else {
          desc = `Everyone meets at ${ev.station.name} (Destination)`;
          headlineParts.push(desc);
        }
      } else {
        desc = `All arrive together at ${ev.station.name}`;
      }
    } else if (ev.eventType === 'JOIN') {
      const joiners = ev.arrivingGroups.filter((g) => g.length === 1).flat();
      desc =
        joiners.length > 0
          ? `${fmtNames(joiners)} join${joiners.length === 1 ? 's' : ''} at ${ev.station.name}`
          : `Subgroups merge at ${ev.station.name}`;
      headlineParts.push(desc);
    } else {
      desc = `${fmtNames(combinedNames)} meet at ${ev.station.name}`;
      headlineParts.push(desc);
    }

    mergeEvents.push({
      step_number: idx + 1,
      station: ev.station,
      event_type: ev.eventType,
      description: desc,
      arriving_groups: ev.arrivingGroups,
      combined_members: combinedNames,
      combined_member_indices: ev.combinedIndices,
      at_clock_min: ev.atClockMin,
      wait_spread_min: ev.waitSpreadMin,
    });
  });

  const planTitle =
    headlineParts.length > 0
      ? headlineParts.join(' → ')
      : `Arrive at ${stationsMap.get(destinationId)!.name}`;

  const personItineraries: PersonProgressiveItinerary[] = [];
  let totalDetour = 0;
  let maxRide = 0;

  for (let i = 0; i < friends.length; i++) {
    const f = friends[i];
    const chain = personLegChains.get(i) ?? [];
    const fullStations: Station[] = [];
    const linesUsed: string[] = [];
    const interchanges: string[] = [];
    let rideTime = 0;

    chain.forEach((leg, legIdx) => {
      rideTime += leg.travel_time_min;
      leg.path_stations.forEach((ps, sIdx) => {
        if (legIdx > 0 && sIdx === 0) return;
        fullStations.push(ps);
      });
      for (const ln of leg.lines_used) {
        if (linesUsed.length === 0 || linesUsed[linesUsed.length - 1] !== ln) {
          linesUsed.push(ln);
        }
      }
      if (legIdx > 0 && chain[legIdx - 1].lines_used.length > 0 && leg.lines_used.length > 0) {
        const prevLn = chain[legIdx - 1].lines_used[chain[legIdx - 1].lines_used.length - 1];
        const nextLn = leg.lines_used[0];
        if (prevLn !== nextLn) {
          rideTime += TRANSFER_PENALTY_MIN;
          interchanges.push(leg.from_station_name);
        }
      }
    });

    if (fullStations.length === 0) fullStations.push(stationsMap.get(f.origin_station_id)!);

    rideTime = round1(rideTime);
    const directT = round1(friendCosts[i].get(destinationId) ?? rideTime);
    const detour = round1(Math.max(0, rideTime - directT));
    totalDetour += detour;
    maxRide = Math.max(maxRide, rideTime);

    const joinId = personFirstJoin.get(i) ?? destinationId;
    const joinSt = stationsMap.get(joinId)!;
    const firstEvClock =
      mergeEvents.find((ev) => ev.station.id === joinId)?.at_clock_min ?? totalArrivalClock;

    let firstLegTime = 0;
    let transferAtJoin = 0;
    if (chain.length > 0 && f.origin_station_id !== joinId && chain[0].to_station_id === joinId) {
      firstLegTime = chain[0].travel_time_min;
      if (chain.length >= 2 && chain[0].lines_used.length > 0 && chain[1].lines_used.length > 0) {
        if (chain[0].lines_used[chain[0].lines_used.length - 1] !== chain[1].lines_used[0]) {
          transferAtJoin = TRANSFER_PENALTY_MIN;
        }
      }
    }

    const bufMin = Math.max(0, Math.round(Number(f.reach_buffer_min || 0)));
    const recLeave = round1(Math.max(0, firstEvClock - firstLegTime - transferAtJoin - bufMin));

    personItineraries.push({
      friend_name: f.name,
      friend_index: i,
      origin_station_id: f.origin_station_id,
      origin_station_name: stationsMap.get(f.origin_station_id)!.name,
      join_station_id: joinId,
      join_station_name: joinSt.name,
      direct_time_min: directT,
      total_ride_time_min: rideTime,
      detour_min: detour,
      recommended_leave_at_min: recLeave,
      full_path_stations: fullStations,
      lines_used: linesUsed,
      interchanges,
      reach_buffer_min: bufMin,
    });
  }

  const sharedPersonMin = round1(
    routeLegs
      .filter((l) => l.member_indices.length >= 2)
      .reduce((sum, l) => sum + l.travel_time_min * l.member_indices.length, 0)
  );

  return {
    plan_rank: planRank,
    plan_title: planTitle,
    destination_station: stationsMap.get(destinationId)!,
    route_legs: routeLegs,
    merge_events: mergeEvents,
    person_itineraries: personItineraries,
    total_detour_min: round1(totalDetour),
    total_shared_person_min: sharedPersonMin,
    max_travel_time_min: round1(maxRide),
    total_arrival_clock_min: round1(totalArrivalClock),
    score: round1(rawTree.score),
  };
}

export function planProgressiveMeetupLocal(req: ProgressivePlanRequest): ProgressivePlan[] {
  const stationsMap = getStationsMap();
  validateInputs(req.friends, req.destination_station_id, stationsMap);

  const anyUc =
    Boolean(stationsMap.get(req.destination_station_id)?.is_under_construction) ||
    req.friends.some((f) => Boolean(stationsMap.get(f.origin_station_id)?.is_under_construction));
  const useUc = anyUc ? true : Boolean(req.include_under_construction);

  const adj = buildAdjGraph(useUc);
  const friendCosts = req.friends.map((f) => dijkstraAllCosts(f.origin_station_id, adj));
  const destCosts = dijkstraAllCosts(req.destination_station_id, adj);
  const candidates = collectCandidates(
    req.friends,
    req.destination_station_id,
    friendCosts,
    destCosts,
    stationsMap,
    adj,
    useUc
  );

  const distMap = new Map<string, Map<string, number>>();
  for (const c of candidates) {
    distMap.set(c, dijkstraAllCosts(c, adj));
  }

  const maxPlans = req.max_plans ?? 3;
  const plans: ProgressivePlan[] = [];
  const seenSig = new Set<string>();
  const getSig = (p: ProgressivePlan) =>
    p.merge_events
      .map((ev) => `${ev.station.id}:${[...ev.combined_member_indices].sort((a, b) => a - b).join(',')}`)
      .join('|');

  if (req.friends.length <= 6) {
    const rawTop = solveProgressiveDP(
      req.friends,
      req.destination_station_id,
      candidates,
      friendCosts,
      destCosts,
      distMap
    );
    if (rawTop) {
      const p1 = materializeProgressivePlan(
        1,
        rawTop,
        req.friends,
        req.destination_station_id,
        friendCosts,
        stationsMap,
        adj
      );
      if (p1) {
        seenSig.add(getSig(p1));
        plans.push(p1);

        if (maxPlans > 1) {
          const hubIds = p1.merge_events
            .filter((ev) => ev.station.id !== req.destination_station_id)
            .map((ev) => ev.station.id);
          const alts: Array<{ score: number; root: RawTreeNode }> = [];
          for (const hId of hubIds) {
            const alt = solveProgressiveDP(
              req.friends,
              req.destination_station_id,
              candidates,
              friendCosts,
              destCosts,
              distMap,
              new Set([hId])
            );
            if (alt) alts.push(alt);
          }
          alts.sort((a, b) => a.score - b.score);
          for (const alt of alts) {
            if (plans.length >= maxPlans) break;
            const pAlt = materializeProgressivePlan(
              plans.length + 1,
              alt,
              req.friends,
              req.destination_station_id,
              friendCosts,
              stationsMap,
              adj
            );
            if (pAlt && !seenSig.has(getSig(pAlt))) {
              seenSig.add(getSig(pAlt));
              plans.push(pAlt);
            }
          }
        }
      }
    }
  } else {
    const rawGreedy = solveProgressiveGreedy(
      req.friends,
      req.destination_station_id,
      candidates,
      friendCosts,
      destCosts,
      distMap
    );
    if (rawGreedy) {
      const p1 = materializeProgressivePlan(
        1,
        rawGreedy,
        req.friends,
        req.destination_station_id,
        friendCosts,
        stationsMap,
        adj
      );
      if (p1) plans.push(p1);
    }
  }

  plans.forEach((p, idx) => {
    p.plan_rank = idx + 1;
  });
  return plans.slice(0, maxPlans);
}

const SUGGESTED_HUB_CATALOG: Record<string, { vibes: string[]; note: string }> = {
  RAJIV_CHOWK: { vibes: ['cafes', 'shopping', 'budget'], note: 'Connaught Place • Cafes, shopping circles & central hub' },
  HAUZ_KHAS: { vibes: ['cafes', 'nature'], note: 'Hauz Khas Village • Cafes, Deer Park & lakeside galleries' },
  KHAN_MARKET: { vibes: ['cafes', 'shopping'], note: 'Khan Market • Indie bookstores, cafes & dining' },
  MANDI_HOUSE: { vibes: ['cafes', 'heritage'], note: 'Cultural Hub • Theatres, Triveni & Bengali Market' },
  DILLI_HAAT_INA: { vibes: ['budget', 'shopping', 'heritage'], note: 'Dilli Haat • Regional food stalls, crafts & open-air market' },
  CHANDNI_CHOWK: { vibes: ['heritage', 'budget'], note: 'Old Delhi • Paranthe Wali Gali, Jama Masjid & Red Fort' },
  LAJPAT_NAGAR: { vibes: ['shopping', 'budget'], note: 'Central Market • Street shopping, momos & cafes' },
  NOIDA_SEC_18: { vibes: ['shopping', 'cafes'], note: 'Noida Sector 18 • DLF Mall of India, GIP & Atta Market' },
  CYBER_CITY: { vibes: ['cafes', 'shopping'], note: 'CyberHub • Dining, breweries & live entertainment' },
  VISHWAVIDYALAYA: { vibes: ['budget', 'cafes'], note: 'North Campus • Hudson Lane cafes, Kamla Nagar & MKT' },
  RAJOURI_GARDEN: { vibes: ['shopping', 'cafes'], note: 'West Delhi Hub • Pacific Mall, City Square & BK Market' },
  KAROL_BAGH: { vibes: ['shopping', 'budget'], note: 'Karol Bagh • Gaffar Market, Ajmal Khan Road & street food' },
  SAKET: { vibes: ['shopping', 'cafes'], note: 'Saket Malls • Select Citywalk, DLF Avenue & cafes' },
  MALVIYA_NAGAR: { vibes: ['shopping', 'cafes'], note: 'Select Citywalk Link • Malls, Shivalik & Khirki cafes' },
  SAROJINI_NAGAR: { vibes: ['shopping', 'budget'], note: 'Sarojini Market • Budget fashion & Dilli street bites' },
  NEHRU_PLACE: { vibes: ['budget', 'cafes'], note: 'Nehru Place • Tech hub, Epicuria dining & Kalkaji trail' },
  JOR_BAGH: { vibes: ['nature', 'heritage'], note: 'Lodhi Colony • Lodhi Garden, street art & Safdarjung Tomb' },
  SUPREME_COURT: { vibes: ['nature', 'heritage'], note: 'Pragati Maidan • Sunder Nursery, Purana Qila & National Crafts' },
  AKSHARDHAM: { vibes: ['heritage', 'nature'], note: 'Akshardham • Monument campus & riverside promenade' },
  PATEL_CHOWK: { vibes: ['heritage', 'nature'], note: 'Central Vista • Jantar Mantar, India Gate lawn & museums' },
  JANPATH: { vibes: ['shopping', 'budget', 'cafes'], note: 'Janpath Market • Boho crafts, Connaught Place & Agrasen Ki Baoli' },
  BOTANICAL_GARDEN: { vibes: ['nature', 'shopping'], note: 'Noida Gateway • Okhla Bird Sanctuary & easy Blue-Magenta hub' },
  KASHMERE_GATE: { vibes: ['heritage', 'budget'], note: "Major Triad Hub • St. James' Church, Old Delhi & ISBT link" },
  NETAJI_SUBHASH_PLACE: { vibes: ['shopping', 'cafes'], note: 'NSP North Hub • D-Mall dining, multiplexes & Pitampura' },
  MILLENNIUM_CITY_CENTRE: { vibes: ['cafes', 'shopping'], note: 'Gurugram Hub • Leisure Valley & Galleria Market link' },
  ANAND_VIHAR_ISBT: { vibes: ['shopping'], note: 'East NCR Hub • EDM Mall, rail terminal & Namo Bharat link' },
  DWARKA_SEC_21: { vibes: ['shopping'], note: 'West NCR Gateway • Pacific D21 Mall & Airport Express link' },
  PARI_CHOWK: { vibes: ['nature', 'shopping'], note: 'Greater Noida • Grand Venice Mall & green sector plaza' },
};

export function suggestDestinationsLocal(req: SuggestDestinationsRequest): SuggestedDestinationOption[] {
  const stationsMap = getStationsMap();
  if (!req.friends || req.friends.length < 2) {
    throw new Error('At least 2 members are required to suggest destinations.');
  }
  for (const f of req.friends) {
    if (!stationsMap.has(f.origin_station_id)) {
      throw new Error(`Origin station '${f.origin_station_id}' not found.`);
    }
  }

  const anyUc = req.friends.some((f) => Boolean(stationsMap.get(f.origin_station_id)?.is_under_construction));
  const useUc = anyUc ? true : Boolean(req.include_under_construction);
  const adj = buildAdjGraph(useUc);

  const originIds = new Set(req.friends.map((f) => f.origin_station_id));
  const friendCosts = req.friends.map((f) => dijkstraAllCosts(f.origin_station_id, adj));
  const normVibe = (req.vibe || '').trim().toLowerCase();
  const useVibeFilter = Boolean(normVibe && normVibe !== 'all');
  const maxResults = req.max_results ?? 8;

  const candidateIds: string[] = [];
  for (const stId of Object.keys(SUGGESTED_HUB_CATALOG)) {
    const st = stationsMap.get(stId);
    if (!st || originIds.has(stId)) continue;
    if (st.is_under_construction && !useUc) continue;
    const { vibes } = SUGGESTED_HUB_CATALOG[stId];
    if (useVibeFilter && !vibes.includes(normVibe)) continue;
    candidateIds.push(stId);
  }

  if (!useVibeFilter || candidateIds.length < maxResults) {
    for (const [stId, st] of stationsMap.entries()) {
      if (originIds.has(stId) || SUGGESTED_HUB_CATALOG[stId]) continue;
      if (!st.is_interchange) continue;
      if (st.is_under_construction && !useUc) continue;
      candidateIds.push(stId);
    }
  }

  const scored: SuggestedDestinationOption[] = [];
  for (const stId of candidateIds) {
    const st = stationsMap.get(stId)!;
    const perFriend: number[] = [];
    let reachable = true;
    for (let i = 0; i < req.friends.length; i++) {
      const c = friendCosts[i].get(stId);
      if (c === undefined) {
        reachable = false;
        break;
      }
      const buf = Math.max(0, Number(req.friends[i].reach_buffer_min || 0));
      perFriend.push(round1(c + buf));
    }
    if (!reachable || perFriend.length === 0) continue;

    const totalT = round1(perFriend.reduce((a, b) => a + b, 0));
    const maxT = round1(Math.max(...perFriend));
    const minT = round1(Math.min(...perFriend));
    const spread = round1(maxT - minT);

    const cat = SUGGESTED_HUB_CATALOG[stId];
    const isCurated = Boolean(cat);
    const vibes = cat ? cat.vibes : st.is_interchange ? ['hub'] : [];
    const note = cat
      ? cat.note
      : `Major Interchange (${getStationLines(st, adj).join(', ')})`;

    const score = round1(
      totalT + 1.8 * spread + 0.4 * maxT - (isCurated ? 6.0 : 0.0) - (st.is_interchange ? 2.0 : 0.0)
    );

    scored.push({
      station_id: stId,
      station_name: st.name,
      line: st.line,
      line_code: st.line_code,
      is_interchange: st.is_interchange,
      vibes,
      hangout_note: note,
      max_travel_time_min: maxT,
      min_travel_time_min: minT,
      total_group_travel_time_min: totalT,
      wait_time_spread_min: spread,
      per_friend_minutes: perFriend,
      score,
    });
  }

  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, maxResults);
}

/**
 * Estimates fastest metro transit time (minutes) between any two stations on the network.
 */
export function estimateMetroRideMinutes(
  fromStationId: string,
  toStationId: string,
  includeUnderConstruction = true
): number | null {
  if (!fromStationId || !toStationId) return null;
  if (fromStationId === toStationId) return 0;
  const adj = buildAdjGraph(includeUnderConstruction);
  const costs = dijkstraAllCosts(fromStationId, adj);
  const dist = costs.get(toStationId);
  return dist !== undefined ? Math.round(dist * 10) / 10 : null;
}
