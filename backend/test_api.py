from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"
    assert data["station_count"] >= 350


def test_get_stations():
    response = client.get("/api/stations")
    assert response.status_code == 200
    stations = response.json()
    assert isinstance(stations, list)
    assert len(stations) >= 350
    ids = {s["id"] for s in stations}
    # Check coverage across DMRC, Aqua, Rapid Metro, Namo Bharat, Meerut Metro, and Ph-IV/V
    for expected in (
        "RAJIV_CHOWK",
        "PARI_CHOWK",
        "MODIPURAM",
        "MEERUT_CENTRAL",
        "CYBER_CITY",
        "YASHOBHOOMI_DWARKA_SEC_25",
        "BURARI",
        "DEEPALI_CHOWK",
        "INDIA_GATE",
        "SAKET_G_BLOCK",
        "KUNDLI",
    ):
        assert expected in ids, f"Missing expected station: {expected}"
    # Every station has map schematic coordinates
    assert all(s["map_x"] is not None and s["map_y"] is not None for s in stations)


def test_get_edges():
    response = client.get("/api/edges")
    assert response.status_code == 200
    edges = response.json()
    assert isinstance(edges, list)
    assert len(edges) >= 390


def test_madhuban_chowk_no_interchange():
    stations = {s["id"]: s for s in client.get("/api/stations").json()}
    assert stations["MADHUBAN_CHOWK"]["is_interchange"] is False
    assert stations["PITAMPURA"]["is_interchange"] is False
    edges = client.get("/api/edges").json()
    for e in edges:
        pair = {e["source_station_id"], e["target_station_id"]}
        assert pair != {"MADHUBAN_CHOWK", "PITAMPURA"}, "Walkway between Madhuban Chowk and Pitampura should not exist"


def test_get_presets():
    response = client.get("/api/presets")
    assert response.status_code == 200
    presets = response.json()
    assert isinstance(presets, list)
    assert len(presets) >= 4


def test_analyze_meetup_validation():
    response = client.post(
        "/api/meetup/analyze",
        json={
            "friends": [{"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"}],
            "destination_station_id": "NEW_DELHI",
        },
    )
    assert response.status_code == 400


def test_analyze_meetup_not_found():
    response = client.post(
        "/api/meetup/analyze",
        json={
            "friends": [
                {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
                {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
            ],
            "destination_station_id": "INVALID_STATION",
        },
    )
    assert response.status_code == 404


def test_analyze_and_breakdown_preset_1():
    analyze_res = client.post(
        "/api/meetup/analyze",
        json={
            "friends": [
                {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
                {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
                {"name": "Rohan", "origin_station_id": "HAUZ_KHAS"},
            ],
            "destination_station_id": "NEW_DELHI",
            "max_results": 5,
        },
    )
    assert analyze_res.status_code == 200
    options = analyze_res.json()
    assert len(options) == 5
    top_hub = options[0]["meetup_station_id"]

    breakdown_res = client.post(
        "/api/meetup/breakdown",
        json={
            "friends": [
                {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
                {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
                {"name": "Rohan", "origin_station_id": "HAUZ_KHAS"},
            ],
            "destination_station_id": "NEW_DELHI",
            "selected_meetup_station_id": top_hub,
        },
    )
    assert breakdown_res.status_code == 200
    bd = breakdown_res.json()
    assert len(bd["friends_breakdown"]) == 3
    for fb in bd["friends_breakdown"]:
        assert len(fb["leg1"]["path_stations"]) >= 1
        assert len(fb["leg2"]["path_stations"]) >= 1


def test_analyze_cross_ncr_corridors_and_walkway():
    # Friends from Aqua Line (Pari Chowk), Meerut Metro (Meerut Central), Rapid Metro (Cyber City) -> Mandi House
    res = client.post(
        "/api/meetup/analyze",
        json={
            "friends": [
                {"name": "Neha", "origin_station_id": "PARI_CHOWK"},
                {"name": "Kabir", "origin_station_id": "MEERUT_CENTRAL"},
                {"name": "Tara", "origin_station_id": "CYBER_CITY"},
            ],
            "destination_station_id": "MANDI_HOUSE",
            "max_results": 5,
        },
    )
    assert res.status_code == 200
    options = res.json()
    assert len(options) >= 1

    # Verify breakdown includes walkway transfer without "Walkway" polluting lines_used
    bd_res = client.post(
        "/api/meetup/breakdown",
        json={
            "friends": [
                {"name": "Neha", "origin_station_id": "PARI_CHOWK"},
                {"name": "Kabir", "origin_station_id": "MEERUT_CENTRAL"},
                {"name": "Tara", "origin_station_id": "CYBER_CITY"},
            ],
            "destination_station_id": "MANDI_HOUSE",
            "selected_meetup_station_id": options[0]["meetup_station_id"],
        },
    )
    assert bd_res.status_code == 200
    bd = bd_res.json()
    for fb in bd["friends_breakdown"]:
        assert "Walkway" not in fb["leg1"]["lines_used"]
        assert "Walkway" not in fb["leg2"]["lines_used"]


def test_analyze_under_construction_auto_enabled():
    # Selecting under-construction stations (India Gate + Saket G Block -> Narela) must auto-succeed
    res = client.post(
        "/api/meetup/analyze",
        json={
            "friends": [
                {"name": "Aarav", "origin_station_id": "INDIA_GATE"},
                {"name": "Meera", "origin_station_id": "SAKET_G_BLOCK"},
            ],
            "destination_station_id": "NARELA",
        },
    )
    assert res.status_code == 200
    options = res.json()
    assert len(options) >= 1


def test_progressive_plan_no_uturn_rajouri_mayapuri():
    # A (NSP) & B (Uttam Nagar West) converge at Rajouri Garden, C (Mayapuri) joins en-route -> Dilli Haat INA
    res = client.post(
        "/api/meetup/progressive",
        json={
            "friends": [
                {"name": "A", "origin_station_id": "NETAJI_SUBHASH_PLACE"},
                {"name": "B", "origin_station_id": "UTTAM_NAGAR_WEST"},
                {"name": "C", "origin_station_id": "MAYAPURI"},
            ],
            "destination_station_id": "DILLI_HAAT_INA",
            "max_plans": 3,
        },
    )
    assert res.status_code == 200
    plans = res.json()
    assert len(plans) >= 1
    top = plans[0]
    event_stations = [ev["station"]["id"] for ev in top["merge_events"]]
    assert "RAJOURI_GARDEN" in event_stations
    assert "MAYAPURI" in event_stations
    # Verify C has 0 detour (no U-turn back to Rajouri Garden!)
    c_itin = next(p for p in top["person_itineraries"] if p["friend_name"] == "C")
    assert c_itin["detour_min"] == 0.0
    assert c_itin["join_station_id"] == "MAYAPURI"


def test_progressive_plan_seven_friends_greedy():
    res = client.post(
        "/api/meetup/progressive",
        json={
            "friends": [
                {"name": "F1", "origin_station_id": "RITHALA"},
                {"name": "F2", "origin_station_id": "UTTAM_NAGAR_WEST"},
                {"name": "F3", "origin_station_id": "MAYAPURI"},
                {"name": "F4", "origin_station_id": "HAUZ_KHAS"},
                {"name": "F5", "origin_station_id": "NOIDA_CITY_CENTRE"},
                {"name": "F6", "origin_station_id": "VAISHALI"},
                {"name": "F7", "origin_station_id": "SAMAYPUR_BADLI"},
            ],
            "destination_station_id": "MANDI_HOUSE",
            "max_plans": 2,
        },
    )
    assert res.status_code == 200
    plans = res.json()
    assert len(plans) >= 1
    assert len(plans[0]["person_itineraries"]) == 7

