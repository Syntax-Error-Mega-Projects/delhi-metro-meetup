import heapq
from typing import Any, Dict, FrozenSet, List, Optional, Set, Tuple
from models import (
    FriendInput,
    FriendLegBreakdown,
    GroupSummary,
    LegDetail,
    MeetupBreakdownResponse,
    MeetupOption,
    MergeEvent,
    PersonProgressiveItinerary,
    ProgressivePlan,
    RouteEdgeLeg,
    Station,
    SuggestedDestinationOption,
)

TRANSFER_PENALTY_MIN = 5.0
WALKWAY_LINE = "Walkway"


def build_adj_graph(
    edges: List[dict], include_under_construction: bool = True
) -> Dict[str, List[Tuple[str, str, float]]]:
    """
    Builds adjacency list: adj[u] = [(v, line, travel_time_min), ...]
    Respects directed/stored bidirectional metro edges and under-construction filtering.
    Note: edges table already stores both (u -> v) and (v -> u), so iterate once per row.
    Wait: check if callers pass raw segments or directed edges. database.get_all_edges() returns
    all rows from `edges`, which already includes both forward and reverse rows.
    Deduplicate (u, v, line) cleanly so edges aren't doubled.
    """
    adj: Dict[str, List[Tuple[str, str, float]]] = {}
    seen: Set[Tuple[str, str, str]] = set()
    for edge in edges:
        if not include_under_construction and edge.get("is_under_construction"):
            continue
        u = edge["source_station_id"]
        v = edge["target_station_id"]
        line = edge["line"]
        t = float(edge["travel_time_min"])

        for a, b in ((u, v), (v, u)):
            key = (a, b, line)
            if key in seen:
                continue
            seen.add(key)
            if a not in adj:
                adj[a] = []
            adj[a].append((b, line, t))
    return adj


def get_station_lines(station: Station, adj: Dict[str, List[Tuple[str, str, float]]]) -> List[str]:
    """
    Returns unique transit line names associated with a station (excluding walkway links).
    """
    lines_set: Set[str] = set()

    if station.line:
        parts = [p.strip() for p in station.line.replace("/", ",").split(",") if p.strip()]
        for p in parts:
            if p != WALKWAY_LINE:
                lines_set.add(p)

    for _, edge_line, _ in adj.get(station.id, []):
        if edge_line and edge_line != WALKWAY_LINE:
            lines_set.add(edge_line)

    return sorted(list(lines_set))


def _step_transition(curr_line: Optional[str], edge_line: str) -> Tuple[float, Optional[str]]:
    """Computes transfer penalty and next line state for a single edge step."""
    if edge_line == WALKWAY_LINE:
        # Walking between linked platforms incurs only walk time; next train incurs the 5m penalty
        return 0.0, None if curr_line is None else WALKWAY_LINE
    if curr_line is None or curr_line == edge_line:
        return 0.0, edge_line
    return TRANSFER_PENALTY_MIN, edge_line


def dijkstra_all_costs(
    origin_id: str,
    adj: Dict[str, List[Tuple[str, str, float]]],
) -> Dict[str, float]:
    """
    Single-source Dijkstra computing shortest travel time from `origin_id` to all reachable nodes.
    O((V + E) log V) — handles 350+ stations in ~1ms.
    """
    pq: List[Tuple[float, str, Optional[str]]] = [(0.0, origin_id, None)]
    state_dist: Dict[Tuple[str, Optional[str]], float] = {(origin_id, None): 0.0}
    best_station_cost: Dict[str, float] = {origin_id: 0.0}

    while pq:
        cost, u, curr_line = heapq.heappop(pq)
        if cost > state_dist.get((u, curr_line), float("inf")):
            continue

        for v, edge_line, t_min in adj.get(u, []):
            penalty, next_line = _step_transition(curr_line, edge_line)
            new_cost = cost + t_min + penalty
            state = (v, next_line)
            if new_cost < state_dist.get(state, float("inf")):
                state_dist[state] = new_cost
                if new_cost < best_station_cost.get(v, float("inf")):
                    best_station_cost[v] = new_cost
                heapq.heappush(pq, (new_cost, v, next_line))

    return best_station_cost


def dijkstra_shortest_path(
    origin_id: str,
    target_id: str,
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
) -> Optional[LegDetail]:
    """
    Dijkstra shortest path algorithm with Line Transfer Penalty (5.0 minutes) using parent pointers.
    """
    if origin_id not in stations_map or target_id not in stations_map:
        return None

    if origin_id == target_id:
        st = stations_map[origin_id]
        return LegDetail(
            from_station_id=origin_id,
            from_station_name=st.name,
            to_station_id=target_id,
            to_station_name=st.name,
            path_stations=[st],
            lines_used=[],
            travel_time_min=0.0,
            num_stations=1,
            interchanges=[],
        )

    start_state: Tuple[str, Optional[str]] = (origin_id, None)
    pq: List[Tuple[float, str, Optional[str]]] = [(0.0, origin_id, None)]
    dist: Dict[Tuple[str, Optional[str]], float] = {start_state: 0.0}
    parent: Dict[Tuple[str, Optional[str]], Optional[Tuple[str, Optional[str]]]] = {start_state: None}

    best_final_cost: Optional[float] = None
    best_final_state: Optional[Tuple[str, Optional[str]]] = None

    while pq:
        cost, u, curr_line = heapq.heappop(pq)
        state = (u, curr_line)
        if cost > dist.get(state, float("inf")):
            continue

        if u == target_id:
            best_final_cost = cost
            best_final_state = state
            break

        for v, edge_line, t_min in adj.get(u, []):
            penalty, next_line = _step_transition(curr_line, edge_line)
            new_cost = cost + t_min + penalty
            next_state = (v, next_line)

            if new_cost < dist.get(next_state, float("inf")):
                dist[next_state] = new_cost
                parent[next_state] = state
                heapq.heappush(pq, (new_cost, v, next_line))

    if best_final_state is None or best_final_cost is None:
        return None

    # Reconstruct path
    rev_path: List[Tuple[str, Optional[str]]] = []
    cur: Optional[Tuple[str, Optional[str]]] = best_final_state
    while cur is not None:
        rev_path.append(cur)
        cur = parent.get(cur)
    best_final_path = list(reversed(rev_path))

    path_stations = [stations_map[s_id] for s_id, _ in best_final_path]
    lines_used: List[str] = []
    interchanges: List[str] = []

    for i in range(1, len(best_final_path)):
        prev_st_id, prev_line = best_final_path[i - 1]
        _, curr_line = best_final_path[i]

        if curr_line and curr_line != WALKWAY_LINE and (not lines_used or lines_used[-1] != curr_line):
            lines_used.append(curr_line)

        if prev_line is not None and curr_line is not None and prev_line != curr_line:
            if curr_line == WALKWAY_LINE:
                continue  # Record interchange when boarding the next transit line
            if prev_line == WALKWAY_LINE and i >= 2:
                walk_from_id = best_final_path[i - 2][0]
                interchanges.append(
                    f"{stations_map[walk_from_id].name} ↔ {stations_map[prev_st_id].name} (Walkway)"
                )
            else:
                interchanges.append(stations_map[prev_st_id].name)

    return LegDetail(
        from_station_id=origin_id,
        from_station_name=stations_map[origin_id].name,
        to_station_id=target_id,
        to_station_name=stations_map[target_id].name,
        path_stations=path_stations,
        lines_used=lines_used,
        travel_time_min=round(best_final_cost, 1),
        num_stations=len(path_stations),
        interchanges=interchanges,
    )


def find_meetup_options(
    friends: List[FriendInput],
    destination_station_id: str,
    max_results: int,
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
    include_under_construction: bool = False,
) -> List[MeetupOption]:
    """
    Calculates and ranks optimal meetup stations using O((F + 1) * (V + E) log V) multi-source Dijkstra.
    """
    friend_costs: List[Dict[str, float]] = [
        dijkstra_all_costs(f.origin_station_id, adj) for f in friends
    ]
    # Because edges & transfer penalties are symmetric, shortest M -> D equals D -> M
    dest_costs: Dict[str, float] = dijkstra_all_costs(destination_station_id, adj)

    regular_candidates: List[MeetupOption] = []
    fallback_candidates: List[MeetupOption] = []

    for m_id, st_m in stations_map.items():
        if not include_under_construction and st_m.is_under_construction:
            continue

        leg1_raw = [fc.get(m_id) for fc in friend_costs]
        if any(c is None for c in leg1_raw):
            continue

        leg2_cost = dest_costs.get(m_id)
        if leg2_cost is None:
            continue

        leg1_times = [round(float(c), 1) for c in leg1_raw]  # type: ignore
        leg2_time = round(float(leg2_cost), 1)

        # Backtrack filter: Leg 1 + Leg 2 <= 2.5x direct origin -> destination
        is_backtrack = False
        for idx, _ in enumerate(friends):
            direct_t = friend_costs[idx].get(destination_station_id)
            if direct_t is not None and direct_t > 0:
                if (leg1_times[idx] + leg2_time) > 2.5 * direct_t:
                    is_backtrack = True
                    break

        total_group_time = round(sum(leg1_times), 1)
        max_t = round(max(leg1_times), 1)
        min_t = round(min(leg1_times), 1)
        wait_spread = round(max_t - min_t, 1)

        st_lines = get_station_lines(st_m, adj)
        is_interchange = st_m.is_interchange

        interchange_bonus = 5.0 if is_interchange else 0.0
        score = round(total_group_time + (1.5 * wait_spread) - interchange_bonus, 1)

        opt = MeetupOption(
            meetup_station_id=m_id,
            meetup_station_name=st_m.name,
            is_interchange=is_interchange,
            lines=st_lines,
            total_group_travel_time_min=total_group_time,
            max_travel_time_min=max_t,
            min_travel_time_min=min_t,
            wait_time_spread_min=wait_spread,
            score=score,
            is_hub_fallback=is_backtrack,
        )

        if is_backtrack:
            fallback_candidates.append(opt)
        else:
            regular_candidates.append(opt)

    regular_candidates.sort(key=lambda c: c.score)
    if len(regular_candidates) >= max_results:
        return regular_candidates[:max_results]

    fallback_candidates.sort(key=lambda c: c.score)
    combined = regular_candidates + fallback_candidates[: max_results - len(regular_candidates)]
    return combined


def compute_meetup_breakdown(
    friends: List[FriendInput],
    destination_station_id: str,
    selected_meetup_station_id: str,
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
) -> MeetupBreakdownResponse:
    """
    Generates leg-by-leg breakdown for selected meetup station.
    """
    meetup_st = stations_map[selected_meetup_station_id]
    dest_st = stations_map[destination_station_id]

    friends_breakdown: List[FriendLegBreakdown] = []
    leg1_times: List[float] = []

    leg2_shared = dijkstra_shortest_path(selected_meetup_station_id, destination_station_id, stations_map, adj)
    if leg2_shared is None:
        raise ValueError(f"Path not found from meetup station '{meetup_st.name}' to '{dest_st.name}'.")

    for f in friends:
        origin_st = stations_map[f.origin_station_id]
        leg1 = dijkstra_shortest_path(f.origin_station_id, selected_meetup_station_id, stations_map, adj)

        if leg1 is None:
            raise ValueError(f"Path not found for friend {f.name}")

        leg1_times.append(leg1.travel_time_min)

        friends_breakdown.append(
            FriendLegBreakdown(
                friend_name=f.name,
                origin_station_id=f.origin_station_id,
                origin_station_name=origin_st.name,
                leg1=leg1,
                leg2=leg2_shared,
                total_travel_time_min=round(leg1.travel_time_min + leg2_shared.travel_time_min, 1),
                arrival_offset_min=0.0,
            )
        )

    min_leg1 = min(leg1_times)
    max_leg1 = max(leg1_times)

    for fb in friends_breakdown:
        fb.arrival_offset_min = round(fb.leg1.travel_time_min - min_leg1, 1)

    first_friend = next(fb.friend_name for fb in friends_breakdown if fb.leg1.travel_time_min == min_leg1)
    last_friend = next(fb.friend_name for fb in friends_breakdown if fb.leg1.travel_time_min == max_leg1)

    total_group_time = round(sum(leg1_times), 1)
    wait_spread = round(max_leg1 - min_leg1, 1)

    summary = GroupSummary(
        meetup_station_id=selected_meetup_station_id,
        meetup_station_name=meetup_st.name,
        destination_station_id=destination_station_id,
        destination_station_name=dest_st.name,
        total_group_travel_time_min=total_group_time,
        max_friend_leg1_time_min=round(max_leg1, 1),
        min_friend_leg1_time_min=round(min_leg1, 1),
        wait_time_spread_min=wait_spread,
        first_to_arrive_friend=first_friend,
        last_to_arrive_friend=last_friend,
    )

    return MeetupBreakdownResponse(
        meetup_station=meetup_st,
        destination_station=dest_st,
        group_summary=summary,
        friends_breakdown=friends_breakdown,
    )


# =============================================================================
# PROGRESSIVE EN-ROUTE CONVERGENCE ALGORITHM (ZERO U-TURNS / JOIN EN-ROUTE)
# =============================================================================


def _group_edge_factor(group_size: int) -> float:
    if group_size <= 1:
        return 1.0
    if group_size == 2:
        return 0.72
    if group_size == 3:
        return 0.58
    return 0.50


def _collect_candidate_stations(
    friends: List[FriendInput],
    destination_id: str,
    friend_costs: List[Dict[str, float]],
    dest_costs: Dict[str, float],
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
    include_under_construction: bool,
) -> List[str]:
    """Selects a compact, high-value candidate set of stations (<=48) for progressive merge DP."""
    must_include: Set[str] = {destination_id}
    for f in friends:
        must_include.add(f.origin_station_id)
        # Include all stations directly on each friend's shortest path to destination
        direct_leg = dijkstra_shortest_path(f.origin_station_id, destination_id, stations_map, adj)
        if direct_leg:
            for ps in direct_leg.path_stations:
                if ps.is_interchange or ps.id == f.origin_station_id or ps.id == destination_id:
                    must_include.add(ps.id)

    scored_extra: List[Tuple[float, str]] = []
    for st_id, st in stations_map.items():
        if st_id in must_include:
            continue
        if not include_under_construction and st.is_under_construction:
            continue
        d_dest = dest_costs.get(st_id)
        if d_dest is None:
            continue

        detours: List[float] = []
        for idx, fc in enumerate(friend_costs):
            d_o = fc.get(st_id)
            d_direct = fc.get(destination_id)
            if d_o is not None and d_direct is not None:
                detours.append(max(0.0, d_o + d_dest - d_direct))

        if len(detours) < 2:
            continue
        detours.sort()
        # Favor stations near at least two friends' natural corridors, especially interchanges
        inter_bonus = -4.0 if st.is_interchange else 0.0
        heuristic = detours[0] + detours[1] + inter_bonus
        if detours[0] <= 12.0 or st.is_interchange:
            scored_extra.append((heuristic, st_id))

    scored_extra.sort(key=lambda x: x[0])
    candidates = list(must_include)
    max_total = 48
    for _, st_id in scored_extra:
        if len(candidates) >= max_total:
            break
        candidates.append(st_id)

    # Sort topologically: furthest from destination -> destination (0.0)
    candidates.sort(key=lambda s: -dest_costs.get(s, 0.0))
    return candidates


def _solve_progressive_dp(
    friends: List[FriendInput],
    destination_id: str,
    candidates: List[str],
    friend_costs: List[Dict[str, float]],
    dest_costs: Dict[str, float],
    dist_map: Dict[str, Dict[str, float]],
    banned_merge_stations: Optional[Set[str]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Bitmask Merge-Tree DP (exact for k <= 6 friends) over DAG ordered toward destination.
    Returns a raw collapsed tree structure ready for itinerary reconstruction.
    """
    k = len(friends)
    all_mask = (1 << k) - 1
    banned = banned_merge_stations or set()
    detour_weight = 2.6
    inf = float("inf")

    dp: List[Dict[str, float]] = [{} for _ in range(1 << k)]
    action: List[Dict[str, Tuple]] = [{} for _ in range(1 << k)]

    # Base cases: individual friend travelling solo o_i -> u
    for i, f in enumerate(friends):
        mask = 1 << i
        direct_t = friend_costs[i].get(destination_id)
        if direct_t is None:
            return None
        max_allowed_detour = max(9.0, 0.30 * direct_t)
        for u in candidates:
            d_iu = friend_costs[i].get(u)
            d_ud = dest_costs.get(u)
            if d_iu is None or d_ud is None:
                continue
            det = max(0.0, d_iu + d_ud - direct_t)
            if u != f.origin_station_id and u != destination_id and det > max_allowed_detour:
                continue
            dp[mask][u] = d_iu + detour_weight * det
            action[mask][u] = ("LEAF", i, u)

    # Process stations in topological order (furthest from D -> D)
    for u in candidates:
        d_ud = dest_costs.get(u, inf)
        is_merge_allowed = u not in banned

        # 1. Merge transitions at station u
        if is_merge_allowed:
            for mask in range(1, all_mask + 1):
                if mask.bit_count() < 2:
                    continue
                best_cost = dp[mask].get(u, inf)
                best_act = action[mask].get(u)

                sub1 = (mask - 1) & mask
                while sub1 > 0:
                    sub2 = mask ^ sub1
                    if sub1 < sub2:
                        c1 = dp[sub1].get(u, inf)
                        c2 = dp[sub2].get(u, inf)
                        if c1 < inf and c2 < inf:
                            cand_cost = c1 + c2
                            # Slight preference for merging prior to destination if zero detour
                            if u == destination_id and mask == all_mask:
                                cand_cost += 0.6
                            if cand_cost < best_cost:
                                best_cost = cand_cost
                                best_act = ("MERGE", sub1, sub2, u)
                    sub1 = (sub1 - 1) & mask

                if best_act is not None:
                    dp[mask][u] = best_cost
                    action[mask][u] = best_act

        # 2. Advance merged groups (size >= 2) strictly closer to destination
        if u == destination_id:
            continue
        for mask in range(1, all_mask + 1):
            m = mask.bit_count()
            if m < 2:
                continue
            c_u = dp[mask].get(u, inf)
            if c_u >= inf:
                continue
            factor = _group_edge_factor(m)
            for v in candidates:
                d_vd = dest_costs.get(v, inf)
                if d_vd >= d_ud - 0.01:
                    continue
                d_uv = dist_map[u].get(v)
                if d_uv is None:
                    continue
                edge_detour = max(0.0, d_uv + d_vd - d_ud)
                if v != destination_id and edge_detour > 7.0:
                    continue
                move_cost = c_u + factor * d_uv + detour_weight * m * edge_detour
                if move_cost < dp[mask].get(v, inf):
                    dp[mask][v] = move_cost
                    action[mask][v] = ("MOVE", u, mask, v)

    final_score = dp[all_mask].get(destination_id, inf)
    if final_score >= inf:
        return None

    # Reconstruct raw tree and collapse chained MOVE / same-station MERGE nodes
    # Node format: {"station": st, "mask": mask, "children": [child_nodes...]}
    def build_tree(mask: int, st: str) -> Dict[str, Any]:
        act = action[mask][st]
        kind = act[0]
        if kind == "LEAF":
            idx = act[1]
            orig_id = friends[idx].origin_station_id
            leaf_node = {"station": orig_id, "mask": mask, "leaf_idx": idx, "children": []}
            if orig_id == st:
                return leaf_node
            return {"station": st, "mask": mask, "children": [leaf_node]}
        if kind == "MOVE":
            prev_u = act[1]
            child = build_tree(mask, prev_u)
            # If child is a MOVE-only pass-through, skip intermediate pass-through
            if child.get("leaf_idx") is None and len(child["children"]) == 1:
                return {"station": st, "mask": mask, "children": child["children"]}
            return {"station": st, "mask": mask, "children": [child]}
        # MERGE at st: flatten same-station nested binary merges & single-child wrappers
        _, sub1, sub2, _ = act
        c1 = build_tree(sub1, st)
        c2 = build_tree(sub2, st)

        def flatten_same_station(node: Dict[str, Any]) -> List[Dict[str, Any]]:
            if node["station"] == st and node.get("leaf_idx") is None:
                res: List[Dict[str, Any]] = []
                for ch in node["children"]:
                    res.extend(flatten_same_station(ch))
                return res
            return [node]

        return {
            "station": st,
            "mask": mask,
            "children": flatten_same_station(c1) + flatten_same_station(c2),
        }

    root = build_tree(all_mask, destination_id)
    return {"score": final_score, "root": root}


def _solve_progressive_greedy(
    friends: List[FriendInput],
    destination_id: str,
    candidates: List[str],
    friend_costs: List[Dict[str, float]],
    dest_costs: Dict[str, float],
    dist_map: Dict[str, Dict[str, float]],
) -> Optional[Dict[str, Any]]:
    """Fallback Greedy Hierarchical Convergence for > 6 friends."""
    groups: List[Dict[str, Any]] = []
    for i, f in enumerate(friends):
        groups.append({
            "station": f.origin_station_id,
            "mask": 1 << i,
            "members": [i],
            "node": {"station": f.origin_station_id, "mask": 1 << i, "leaf_idx": i, "children": []},
        })

    total_score = 0.0
    while len(groups) > 1:
        best_pair: Optional[Tuple[int, int, str, float]] = None
        for i in range(len(groups)):
            for j in range(i + 1, len(groups)):
                g1, g2 = groups[i], groups[j]
                s1, s2 = g1["station"], g2["station"]
                d1_d = dest_costs.get(s1, float("inf"))
                d2_d = dest_costs.get(s2, float("inf"))
                m1, m2 = len(g1["members"]), len(g2["members"])
                for m_st in candidates:
                    dm_d = dest_costs.get(m_st, float("inf"))
                    if m_st != destination_id and (dm_d > d1_d + 0.01 or dm_d > d2_d + 0.01):
                        continue
                    c1 = (friend_costs[g1["members"][0]].get(m_st) if m1 == 1 and s1 == friends[g1["members"][0]].origin_station_id else dist_map[s1].get(m_st))
                    c2 = (friend_costs[g2["members"][0]].get(m_st) if m2 == 1 and s2 == friends[g2["members"][0]].origin_station_id else dist_map[s2].get(m_st))
                    if c1 is None or c2 is None:
                        continue
                    det1 = max(0.0, c1 + dm_d - d1_d)
                    det2 = max(0.0, c2 + dm_d - d2_d)
                    cost = _group_edge_factor(m1) * c1 + _group_edge_factor(m2) * c2 + 2.6 * (m1 * det1 + m2 * det2) - 0.25 * (m1 + m2) * dm_d
                    if best_pair is None or cost < best_pair[3]:
                        best_pair = (i, j, m_st, cost)

        if best_pair is None:
            return None
        i, j, m_st, cost = best_pair
        g1, g2 = groups[i], groups[j]
        total_score += cost

        merged_members = sorted(g1["members"] + g2["members"])
        merged_mask = g1["mask"] | g2["mask"]

        def _flatten(node: Dict[str, Any]) -> List[Dict[str, Any]]:
            if node["station"] == m_st and node.get("leaf_idx") is None and len(node["children"]) >= 2:
                return [ch for sub in node["children"] for ch in _flatten(sub)]
            return [node]

        new_node = {
            "station": m_st,
            "mask": merged_mask,
            "children": _flatten(g1["node"]) + _flatten(g2["node"]),
        }
        groups = [g for idx, g in enumerate(groups) if idx not in (i, j)]
        groups.append({
            "station": m_st,
            "mask": merged_mask,
            "members": merged_members,
            "node": new_node,
        })

    root = groups[0]["node"]
    if root["station"] != destination_id:
        root = {"station": destination_id, "mask": root["mask"], "children": [root]}
    return {"score": total_score, "root": root}


def _materialize_progressive_plan(
    plan_rank: int,
    raw_tree: Dict[str, Any],
    friends: List[FriendInput],
    destination_id: str,
    friend_costs: List[Dict[str, float]],
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
) -> Optional[ProgressivePlan]:
    """
    Converts a raw merge tree into concrete Dijkstra route legs, chronological merge events,
    and full per-person itineraries.
    """
    route_legs: List[RouteEdgeLeg] = []
    raw_events: List[Dict[str, Any]] = []
    person_leg_chains: Dict[int, List[RouteEdgeLeg]] = {i: [] for i in range(len(friends))}
    person_first_join: Dict[int, str] = {}

    def mask_to_indices(mask: int) -> List[int]:
        return [i for i in range(len(friends)) if (mask >> i) & 1]

    def process_node(node: Dict[str, Any]) -> Tuple[float, List[int], Dict[int, Optional[str]]]:
        """Post-order traversal returning (arrival/departure clock, member indices, incoming line per member)."""
        st_id = node["station"]
        st_obj = stations_map[st_id]

        if node.get("leaf_idx") is not None:
            idx = int(node["leaf_idx"])
            buf = float(max(0, getattr(friends[idx], "reach_buffer_min", 0) or 0))
            return buf, [idx], {idx: None}

        children = node["children"]
        # Case 1: Single child advancing from prev_station -> st_id (e.g. final run to Destination)
        if len(children) == 1:
            ch = children[0]
            ch_clock, ch_indices, ch_lines = process_node(ch)
            from_id = ch["station"]
            if from_id == st_id:
                return ch_clock, ch_indices, ch_lines

            leg = dijkstra_shortest_path(from_id, st_id, stations_map, adj)
            if leg is None:
                raise ValueError(f"Missing path {from_id} -> {st_id}")
            first_out_line = leg.lines_used[0] if leg.lines_used else None
            last_out_line = leg.lines_used[-1] if leg.lines_used else None
            extra_transfer = (
                TRANSFER_PENALTY_MIN
                if first_out_line and any(ln is not None and ln != first_out_line for ln in ch_lines.values())
                else 0.0
            )
            dep_clock = round(ch_clock + extra_transfer, 1)
            arr_clock = round(dep_clock + leg.travel_time_min, 1)
            names = [friends[i].name for i in ch_indices]
            edge_leg = RouteEdgeLeg(
                member_names=names,
                member_indices=ch_indices,
                from_station_id=from_id,
                from_station_name=stations_map[from_id].name,
                to_station_id=st_id,
                to_station_name=st_obj.name,
                path_stations=leg.path_stations,
                lines_used=leg.lines_used,
                travel_time_min=leg.travel_time_min,
                departure_clock_min=dep_clock,
                arrival_clock_min=arr_clock,
            )
            route_legs.append(edge_leg)
            for i in ch_indices:
                person_leg_chains[i].append(edge_leg)

            if st_id == destination_id:
                raw_events.append({
                    "station": st_obj,
                    "event_type": "ARRIVE",
                    "arriving_groups": [names],
                    "combined_indices": ch_indices,
                    "at_clock_min": arr_clock,
                    "wait_spread_min": 0.0,
                })
            return arr_clock, ch_indices, {i: last_out_line for i in ch_indices}

        # Case 2: >= 2 children merging at `st_id`
        arr_times: List[float] = []
        arr_groups: List[List[str]] = []
        arr_group_indices: List[List[int]] = []
        pending_legs: List[Tuple[List[int], str, LegDetail, float]] = []
        combined_lines: Dict[int, Optional[str]] = {}

        for ch in children:
            ch_clock, ch_indices, ch_lines = process_node(ch)
            from_id = ch["station"]
            if from_id == st_id:
                arr_times.append(ch_clock)
                arr_groups.append([friends[i].name for i in ch_indices])
                arr_group_indices.append(ch_indices)
                combined_lines.update(ch_lines)
                for i in ch_indices:
                    if i not in person_first_join:
                        person_first_join[i] = st_id
            else:
                leg = dijkstra_shortest_path(from_id, st_id, stations_map, adj)
                if leg is None:
                    raise ValueError(f"Missing path {from_id} -> {st_id}")
                first_out_line = leg.lines_used[0] if leg.lines_used else None
                last_out_line = leg.lines_used[-1] if leg.lines_used else None
                extra_transfer = (
                    TRANSFER_PENALTY_MIN
                    if first_out_line and any(ln is not None and ln != first_out_line for ln in ch_lines.values())
                    else 0.0
                )
                dep_clock = round(ch_clock + extra_transfer, 1)
                arr_clock = round(dep_clock + leg.travel_time_min, 1)
                arr_times.append(arr_clock)
                arr_groups.append([friends[i].name for i in ch_indices])
                arr_group_indices.append(ch_indices)
                pending_legs.append((ch_indices, from_id, leg, dep_clock))
                for i in ch_indices:
                    combined_lines[i] = last_out_line
                    if i not in person_first_join:
                        person_first_join[i] = st_id

        merge_clock = round(max(arr_times), 1)
        moving_times = [
            t
            for idx_g, t in enumerate(arr_times)
            if len(arr_group_indices[idx_g]) > 1 or stations_map[children[idx_g]["station"]].id != st_id or t > 0
        ]
        spread = round((max(moving_times) - min(moving_times)) if len(moving_times) >= 2 else 0.0, 1)

        for ch_indices, from_id, leg, dep_clock in pending_legs:
            arr_clock = round(dep_clock + leg.travel_time_min, 1)
            edge_leg = RouteEdgeLeg(
                member_names=[friends[i].name for i in ch_indices],
                member_indices=ch_indices,
                from_station_id=from_id,
                from_station_name=stations_map[from_id].name,
                to_station_id=st_id,
                to_station_name=st_obj.name,
                path_stations=leg.path_stations,
                lines_used=leg.lines_used,
                travel_time_min=leg.travel_time_min,
                departure_clock_min=dep_clock,
                arrival_clock_min=arr_clock,
            )
            route_legs.append(edge_leg)
            for i in ch_indices:
                person_leg_chains[i].append(edge_leg)

        combined_indices = sorted(mask_to_indices(node["mask"]))
        has_prior_subgroup = any(len(g) >= 2 for g in arr_groups)
        if st_id == destination_id:
            ev_type = "ARRIVE"
        elif has_prior_subgroup:
            ev_type = "JOIN"
        else:
            ev_type = "MEET"

        raw_events.append({
            "station": st_obj,
            "event_type": ev_type,
            "arriving_groups": arr_groups,
            "combined_indices": combined_indices,
            "at_clock_min": merge_clock,
            "wait_spread_min": spread,
        })
        return merge_clock, combined_indices, combined_lines

    total_arrival_clock, _, _ = process_node(raw_tree["root"])

    # Align each non-destination merge event clock to the outgoing train's departure clock
    # (accounting for any 5-min line-change walk to the shared onward platform).
    for ev in raw_events:
        if ev["event_type"] == "ARRIVE":
            continue
        ev_st_id = ev["station"].id
        ev_members = tuple(sorted(ev["combined_indices"]))
        for rl in route_legs:
            if rl.from_station_id == ev_st_id and tuple(sorted(rl.member_indices)) == ev_members:
                ev["at_clock_min"] = rl.departure_clock_min
                break

    # Sort events chronologically and format descriptions
    raw_events.sort(key=lambda e: (e["at_clock_min"], 1 if e["event_type"] == "ARRIVE" else 0))
    merge_events: List[MergeEvent] = []
    headline_parts: List[str] = []

    def _fmt_names(names: List[str]) -> str:
        if len(names) == 1:
            return names[0]
        if len(names) == 2:
            return f"{names[0]} & {names[1]}"
        return f"{', '.join(names[:-1])} & {names[-1]}"

    for step_idx, ev in enumerate(raw_events, start=1):
        st = ev["station"]
        groups: List[List[str]] = ev["arriving_groups"]
        combined_names = [friends[i].name for i in ev["combined_indices"]]
        ev_type = ev["event_type"]

        if ev_type == "ARRIVE":
            if len(groups) >= 2:
                joiners = [g for g in groups if len(g) == 1]
                existing = [g for g in groups if len(g) >= 2]
                if existing and joiners:
                    join_names = [n for g in joiners for n in g]
                    desc = f"{_fmt_names(join_names)} join{'s' if len(join_names) == 1 else ''} at {st.name} (Destination)"
                    headline_parts.append(desc)
                else:
                    desc = f"Everyone meets at {st.name} (Destination)"
                    headline_parts.append(desc)
            else:
                desc = f"All arrive together at {st.name}"
        elif ev_type == "JOIN":
            joiners = [n for g in groups if len(g) == 1 for n in g]
            if joiners:
                desc = f"{_fmt_names(joiners)} join{'s' if len(joiners) == 1 else ''} at {st.name}"
            else:
                desc = f"Subgroups merge at {st.name}"
            headline_parts.append(desc)
        else:
            desc = f"{_fmt_names(combined_names)} meet at {st.name}"
            headline_parts.append(desc)

        merge_events.append(
            MergeEvent(
                step_number=step_idx,
                station=st,
                event_type=ev_type,
                description=desc,
                arriving_groups=groups,
                combined_members=combined_names,
                combined_member_indices=ev["combined_indices"],
                at_clock_min=ev["at_clock_min"],
                wait_spread_min=ev["wait_spread_min"],
            )
        )

    plan_title = " → ".join(headline_parts) if headline_parts else f"Arrive at {stations_map[destination_id].name}"

    # Build PersonProgressiveItinerary for each friend
    person_itineraries: List[PersonProgressiveItinerary] = []
    total_detour = 0.0
    max_ride = 0.0

    for i, f in enumerate(friends):
        chain = person_leg_chains[i]
        full_stations: List[Station] = []
        lines_used: List[str] = []
        interchanges: List[str] = []
        ride_time = 0.0

        for leg_idx, leg in enumerate(chain):
            ride_time += leg.travel_time_min
            for s_idx, ps in enumerate(leg.path_stations):
                if leg_idx > 0 and s_idx == 0:
                    continue
                full_stations.append(ps)
            for ln in leg.lines_used:
                if not lines_used or lines_used[-1] != ln:
                    lines_used.append(ln)
            # Check transfer between consecutive RouteEdgeLegs at merge hub
            if leg_idx > 0 and chain[leg_idx - 1].lines_used and leg.lines_used:
                prev_ln = chain[leg_idx - 1].lines_used[-1]
                next_ln = leg.lines_used[0]
                if prev_ln != next_ln:
                    ride_time += TRANSFER_PENALTY_MIN
                    interchanges.append(leg.from_station_name)

        if not full_stations:
            full_stations = [stations_map[f.origin_station_id]]

        ride_time = round(ride_time, 1)
        direct_t = round(float(friend_costs[i].get(destination_id, ride_time)), 1)
        detour = round(max(0.0, ride_time - direct_t), 1)
        total_detour += detour
        max_ride = max(max_ride, ride_time)

        join_id = person_first_join.get(i, destination_id)
        join_st = stations_map[join_id]

        # Recommended departure so person reaches the shared platform at join_id right on merge clock
        first_ev_clock = next(
            (ev.at_clock_min for ev in merge_events if ev.station.id == join_id),
            total_arrival_clock,
        )
        if chain and f.origin_station_id != join_id and chain[0].to_station_id == join_id:
            first_leg_time = chain[0].travel_time_min
            transfer_at_join = 0.0
            if len(chain) >= 2 and chain[0].lines_used and chain[1].lines_used:
                if chain[0].lines_used[-1] != chain[1].lines_used[0]:
                    transfer_at_join = TRANSFER_PENALTY_MIN
        else:
            first_leg_time = 0.0
            transfer_at_join = 0.0
        buf_min = int(max(0, getattr(f, "reach_buffer_min", 0) or 0))
        rec_leave = round(max(0.0, first_ev_clock - first_leg_time - transfer_at_join - buf_min), 1)

        person_itineraries.append(
            PersonProgressiveItinerary(
                friend_name=f.name,
                friend_index=i,
                origin_station_id=f.origin_station_id,
                origin_station_name=stations_map[f.origin_station_id].name,
                join_station_id=join_id,
                join_station_name=join_st.name,
                direct_time_min=direct_t,
                total_ride_time_min=ride_time,
                detour_min=detour,
                recommended_leave_at_min=rec_leave,
                full_path_stations=full_stations,
                lines_used=lines_used,
                interchanges=interchanges,
                reach_buffer_min=buf_min,
            )
        )

    shared_person_min = round(
        sum(leg.travel_time_min * len(leg.member_indices) for leg in route_legs if len(leg.member_indices) >= 2),
        1,
    )

    return ProgressivePlan(
        plan_rank=plan_rank,
        plan_title=plan_title,
        destination_station=stations_map[destination_id],
        route_legs=route_legs,
        merge_events=merge_events,
        person_itineraries=person_itineraries,
        total_detour_min=round(total_detour, 1),
        total_shared_person_min=shared_person_min,
        max_travel_time_min=round(max_ride, 1),
        total_arrival_clock_min=round(total_arrival_clock, 1),
        score=round(raw_tree["score"], 1),
    )


def find_progressive_plans(
    friends: List[FriendInput],
    destination_station_id: str,
    max_plans: int,
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
    include_under_construction: bool = False,
) -> List[ProgressivePlan]:
    """
    Computes ranked Progressive En-Route Convergence Plans where subgroups merge along the way
    to Destination (e.g. A & B meet at Rajouri Garden, C joins at Mayapuri) without U-turns.
    """
    friend_costs = [dijkstra_all_costs(f.origin_station_id, adj) for f in friends]
    dest_costs = dijkstra_all_costs(destination_station_id, adj)

    candidates = _collect_candidate_stations(
        friends=friends,
        destination_id=destination_station_id,
        friend_costs=friend_costs,
        dest_costs=dest_costs,
        stations_map=stations_map,
        adj=adj,
        include_under_construction=include_under_construction,
    )

    dist_map: Dict[str, Dict[str, float]] = {}
    for c in candidates:
        dist_map[c] = dijkstra_all_costs(c, adj)

    k = len(friends)
    plans: List[ProgressivePlan] = []
    seen_signatures: Set[Tuple] = set()

    def _signature(p: ProgressivePlan) -> Tuple:
        return tuple(
            (ev.station.id, tuple(sorted(ev.combined_member_indices)))
            for ev in p.merge_events
        )

    if k <= 6:
        raw_top = _solve_progressive_dp(
            friends, destination_station_id, candidates, friend_costs, dest_costs, dist_map
        )
        if raw_top is not None:
            p1 = _materialize_progressive_plan(
                1, raw_top, friends, destination_station_id, friend_costs, stations_map, adj
            )
            if p1:
                seen_signatures.add(_signature(p1))
                plans.append(p1)

                # Generate diverse alternatives by banning intermediate merge hubs used in Plan #1
                if max_plans > 1:
                    hub_ids = [
                        ev.station.id
                        for ev in p1.merge_events
                        if ev.station.id != destination_station_id
                    ]
                    alt_raws: List[Dict[str, Any]] = []
                    for hub_id in hub_ids:
                        alt = _solve_progressive_dp(
                            friends,
                            destination_station_id,
                            candidates,
                            friend_costs,
                            dest_costs,
                            dist_map,
                            banned_merge_stations={hub_id},
                        )
                        if alt is not None:
                            alt_raws.append(alt)

                    alt_raws.sort(key=lambda r: r["score"])
                    for alt in alt_raws:
                        if len(plans) >= max_plans:
                            break
                        p_alt = _materialize_progressive_plan(
                            len(plans) + 1,
                            alt,
                            friends,
                            destination_station_id,
                            friend_costs,
                            stations_map,
                            adj,
                        )
                        if p_alt and _signature(p_alt) not in seen_signatures:
                            seen_signatures.add(_signature(p_alt))
                            plans.append(p_alt)
    else:
        raw_greedy = _solve_progressive_greedy(
            friends, destination_station_id, candidates, friend_costs, dest_costs, dist_map
        )
        if raw_greedy is not None:
            p1 = _materialize_progressive_plan(
                1, raw_greedy, friends, destination_station_id, friend_costs, stations_map, adj
            )
            if p1:
                plans.append(p1)

    for idx, p in enumerate(plans, start=1):
        p.plan_rank = idx
    return plans[:max_plans]


# Curated Delhi-NCR hangout/hub stations with vibe tags for "Suggest Best Destination"
SUGGESTED_HUB_CATALOG: Dict[str, Tuple[List[str], str]] = {
    "RAJIV_CHOWK": (["cafes", "shopping", "budget"], "Connaught Place • Cafes, shopping circles & central hub"),
    "HAUZ_KHAS": (["cafes", "nature"], "Hauz Khas Village • Cafes, Deer Park & lakeside galleries"),
    "KHAN_MARKET": (["cafes", "shopping"], "Khan Market • Indie bookstores, cafes & dining"),
    "MANDI_HOUSE": (["cafes", "heritage"], "Cultural Hub • Theatres, Triveni & Bengali Market"),
    "DILLI_HAAT_INA": (["budget", "shopping", "heritage"], "Dilli Haat • Regional food stalls, crafts & open-air market"),
    "CHANDNI_CHOWK": (["heritage", "budget"], "Old Delhi • Paranthe Wali Gali, Jama Masjid & Red Fort"),
    "LAJPAT_NAGAR": (["shopping", "budget"], "Central Market • Street shopping, momos & cafes"),
    "NOIDA_SEC_18": (["shopping", "cafes"], "Noida Sector 18 • DLF Mall of India, GIP & Atta Market"),
    "CYBER_CITY": (["cafes", "shopping"], "CyberHub • Dining, breweries & live entertainment"),
    "VISHWAVIDYALAYA": (["budget", "cafes"], "North Campus • Hudson Lane cafes, Kamla Nagar & MKT"),
    "RAJOURI_GARDEN": (["shopping", "cafes"], "West Delhi Hub • Pacific Mall, City Square & BK Market"),
    "KAROL_BAGH": (["shopping", "budget"], "Karol Bagh • Gaffar Market, Ajmal Khan Road & street food"),
    "SAKET": (["shopping", "cafes"], "Saket Malls • Select Citywalk, DLF Avenue & cafes"),
    "MALVIYA_NAGAR": (["shopping", "cafes"], "Select Citywalk Link • Malls, Shivalik & Khirki cafes"),
    "SAROJINI_NAGAR": (["shopping", "budget"], "Sarojini Market • Budget fashion & Dilli street bites"),
    "NEHRU_PLACE": (["budget", "cafes"], "Nehru Place • Tech hub, Epicuria dining & Kalkaji trail"),
    "JOR_BAGH": (["nature", "heritage"], "Lodhi Colony • Lodhi Garden, street art & Safdarjung Tomb"),
    "SUPREME_COURT": (["nature", "heritage"], "Pragati Maidan • Sunder Nursery, Purana Qila & National Crafts"),
    "AKSHARDHAM": (["heritage", "nature"], "Akshardham • Monument campus & riverside promenade"),
    "PATEL_CHOWK": (["heritage", "nature"], "Central Vista • Jantar Mantar, India Gate lawn & museums"),
    "JANPATH": (["shopping", "budget", "cafes"], "Janpath Market • Boho crafts, Connaught Place & Agrasen Ki Baoli"),
    "BOTANICAL_GARDEN": (["nature", "shopping"], "Noida Gateway • Okhla Bird Sanctuary & easy Blue-Magenta hub"),
    "KASHMERE_GATE": (["heritage", "budget"], "Major Triad Hub • St. James' Church, Old Delhi & ISBT link"),
    "NETAJI_SUBHASH_PLACE": (["shopping", "cafes"], "NSP North Hub • D-Mall dining, multiplexes & Pitampura"),
    "MILLENNIUM_CITY_CENTRE": (["cafes", "shopping"], "Gurugram Hub • Leisure Valley & Galleria Market link"),
    "ANAND_VIHAR_ISBT": (["shopping"], "East NCR Hub • EDM Mall, rail terminal & Namo Bharat link"),
    "DWARKA_SEC_21": (["shopping"], "West NCR Gateway • Pacific D21 Mall & Airport Express link"),
    "PARI_CHOWK": (["nature", "shopping"], "Greater Noida • Grand Venice Mall & green sector plaza"),
}


def suggest_destinations(
    friends: List[FriendInput],
    stations_map: Dict[str, Station],
    adj: Dict[str, List[Tuple[str, str, float]]],
    vibe: Optional[str] = None,
    max_results: int = 8,
    include_under_construction: bool = False,
) -> List[SuggestedDestinationOption]:
    """
    Ranks fair meetup destinations (hangout hubs + major interchanges) when the group
    has not fixed a destination yet, factoring in metro travel time + arrival reach buffers.
    """
    origin_ids = {f.origin_station_id for f in friends}
    friend_costs = [dijkstra_all_costs(f.origin_station_id, adj) for f in friends]
    norm_vibe = (vibe or "").strip().lower()
    use_vibe_filter = bool(norm_vibe and norm_vibe != "all")

    candidate_ids: List[str] = []
    for st_id in SUGGESTED_HUB_CATALOG:
        st = stations_map.get(st_id)
        if not st or st_id in origin_ids:
            continue
        if st.is_under_construction and not include_under_construction:
            continue
        vibes, _ = SUGGESTED_HUB_CATALOG[st_id]
        if use_vibe_filter and norm_vibe not in vibes:
            continue
        candidate_ids.append(st_id)

    # Also include central interchanges if no vibe filter or few candidates
    if not use_vibe_filter or len(candidate_ids) < max_results:
        for st_id, st in stations_map.items():
            if st_id in origin_ids or st_id in SUGGESTED_HUB_CATALOG:
                continue
            if not st.is_interchange:
                continue
            if st.is_under_construction and not include_under_construction:
                continue
            candidate_ids.append(st_id)

    scored: List[SuggestedDestinationOption] = []
    for st_id in candidate_ids:
        st = stations_map[st_id]
        per_friend: List[float] = []
        reachable = True
        for i, f in enumerate(friends):
            cost = friend_costs[i].get(st_id)
            if cost is None:
                reachable = False
                break
            buf = float(max(0, getattr(f, "reach_buffer_min", 0) or 0))
            per_friend.append(round(cost + buf, 1))
        if not reachable or not per_friend:
            continue

        total_t = round(sum(per_friend), 1)
        max_t = round(max(per_friend), 1)
        min_t = round(min(per_friend), 1)
        spread = round(max_t - min_t, 1)

        catalog_entry = SUGGESTED_HUB_CATALOG.get(st_id)
        is_curated = catalog_entry is not None
        vibes = catalog_entry[0] if catalog_entry else (["hub"] if st.is_interchange else [])
        note = catalog_entry[1] if catalog_entry else (
            f"Major Interchange ({', '.join(get_station_lines(st, adj))})"
        )

        # Fairness + low group ride score (lower = better)
        score = round(
            total_t + 1.8 * spread + 0.4 * max_t - (6.0 if is_curated else 0.0) - (2.0 if st.is_interchange else 0.0),
            1,
        )
        scored.append(
            SuggestedDestinationOption(
                station_id=st_id,
                station_name=st.name,
                line=st.line,
                line_code=st.line_code,
                is_interchange=st.is_interchange,
                vibes=vibes,
                hangout_note=note,
                max_travel_time_min=max_t,
                min_travel_time_min=min_t,
                total_group_travel_time_min=total_t,
                wait_time_spread_min=spread,
                per_friend_minutes=per_friend,
                score=score,
            )
        )

    scored.sort(key=lambda o: o.score)
    return scored[:max_results]
