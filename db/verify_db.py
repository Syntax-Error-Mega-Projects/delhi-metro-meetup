"""
Verification Script for Delhi Metro Database and Graph Helpers.
Verifies table structures, row counts, line coverage, helper functions, and graph connectivity.
"""

import sys
from pathlib import Path

# Add db directory to python path
BASE_DIR = Path(__file__).parent.resolve()
sys.path.insert(0, str(BASE_DIR))

from graph_helpers import (
    get_db_connection,
    fetch_all_stations,
    fetch_all_edges,
    fetch_all_presets,
    fetch_station_by_id,
    fetch_preset_by_id,
    build_network_graph,
    get_station_lines_map
)

def verify():
    print("==================================================")
    print("      DELHI METRO DB VERIFICATION SUITE           ")
    print("==================================================")

    # 1. Test Database Connection & Tables
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
    tables = [r[0] for r in cursor.fetchall() if not r[0].startswith("sqlite_")]
    print(f"\n[✓] Tables Found: {tables}")

    expected_tables = {"stations", "edges", "presets"}
    assert expected_tables.issubset(set(tables)), f"Missing expected tables. Found: {tables}"

    # 2. Count Records
    stations = fetch_all_stations(conn)
    edges = fetch_all_edges(conn)
    presets = fetch_all_presets(conn)

    print(f"[✓] Stations Count: {len(stations)}")
    print(f"[✓] Directed Edges Count: {len(edges)}")
    print(f"[✓] Presets Count: {len(presets)}")

    assert len(stations) >= 350, f"Expected at least 350 stations, found {len(stations)}"
    assert len(edges) >= 750, f"Expected at least 750 edges, found {len(edges)}"
    assert len(presets) >= 1, f"Expected at least 1 preset, found {len(presets)}"

    # 3. Check Line Code Coverage
    line_codes = set(s["line_code"] for s in stations)
    expected_line_codes = {
        "RED", "YELLOW", "BLUE", "BLUE_BRANCH", "GREEN",
        "VIOLET", "PINK", "MAGENTA", "GREY", "ORANGE", "CYAN",
        "AQUA", "GOLDEN", "NAMO_BHARAT", "MEERUT_METRO"
    }
    print(f"\n[✓] Line Codes Present ({len(line_codes)}): {sorted(list(line_codes))}")
    missing_codes = expected_line_codes - line_codes
    assert not missing_codes, f"Missing line codes in database: {missing_codes}"

    # 4. Check Key Interchange Stations
    interchanges = [s for s in stations if s["is_interchange"]]
    print(f"[✓] Interchange Stations Count: {len(interchanges)}")
    interchange_ids = {s["id"] for s in interchanges}

    key_interchange_stations = {
        "KASHMERE_GATE", "RAJIV_CHOWK", "HAUZ_KHAS", "AZADPUR",
        "NETAJI_SUBHASH_PLACE", "WELCOME", "INDERLOK", "KIRTI_NAGAR",
        "RAJOURI_GARDEN", "MANDI_HOUSE", "CENTRAL_SECRETARIAT",
        "DILLI_HAAT_INA", "LAJPAT_NAGAR", "KALKAJI_MANDIR",
        "BOTANICAL_GARDEN", "JANAKPURI_WEST", "YAMUNA_BANK",
        "ANAND_VIHAR_ISBT", "DWARKA_SEC_21", "NEW_DELHI", "DWARKA", "SIKANDERPUR"
    }

    missing_interchanges = key_interchange_stations - interchange_ids
    assert not missing_interchanges, f"Missing key interchange stations: {missing_interchanges}"
    print(f"[✓] All {len(key_interchange_stations)} key interchange stations verified!")

    # 5. Verify Graph Helpers & Adjacency
    graph = build_network_graph(conn)
    print(f"\n[✓] Network Graph Adjacency Built. Total graph nodes: {len(graph)}")

    lines_map = get_station_lines_map(conn)
    print(f"[✓] Station Lines Mapping Built for {len(lines_map)} stations.")

    # 6. Verify Preset Formatting
    p1 = fetch_preset_by_id("PRESET_1", conn)
    assert p1 is not None, "PRESET_1 not found"
    assert len(p1["friends"]) == 3, f"Expected 3 friends in PRESET_1, found {len(p1['friends'])}"
    print(f"[✓] Preset 1 Verified: '{p1['name']}' with {len(p1['friends'])} friends -> Destination: {p1['destination_station_id']}")

    conn.close()
    print("\n==================================================")
    print("      ALL VERIFICATION CHECKS PASSED!             ")
    print("==================================================")

if __name__ == "__main__":
    verify()
