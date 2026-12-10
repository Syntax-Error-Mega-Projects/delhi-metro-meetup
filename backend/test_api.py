import shutil
import database as backend_db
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
    assert stations["MADHUBAN_CHOWK"]["name"] == "Madhuban Chowk"
    assert stations["MADHUBAN_CHOWK_RED"]["name"] == "Madhuban Chowk"
    assert stations["MADHUBAN_CHOWK"]["is_interchange"] is False
    assert stations["MADHUBAN_CHOWK_RED"]["is_interchange"] is False
    assert stations["PUNJABI_BAGH_WEST"]["is_interchange"] is True
    assert "MANGOL_PURI" in stations
    assert "JHANDEWALAN_MANDIR" in stations
    assert "YUGE_YUGEEN_BHARAT" in stations
    edges = client.get("/api/edges").json()
    for e in edges:
        pair = {e["source_station_id"], e["target_station_id"]}
        assert pair != {"MADHUBAN_CHOWK", "MADHUBAN_CHOWK_RED"}, "Walkway/interchange between Red & Magenta Madhuban Chowk should not exist"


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
            "destination_station_id": "NARELA_ANAJ_MANDI",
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


def test_auth_register_login_profile_history_and_members(tmp_path, monkeypatch):
    # Copy metro.db into pytest tmp_path so tests never leave dummy accounts in db/metro.db
    orig_db = backend_db.get_db_path()
    temp_db = tmp_path / "test_metro.db"
    shutil.copy2(orig_db, temp_db)
    monkeypatch.setenv("DB_PATH", str(temp_db))

    # 1. Unauthenticated /me fails with 401
    unauth = client.get("/api/auth/me")
    assert unauth.status_code == 401

    # 2. Register with username, password, and nearest metro station
    reg = client.post(
        "/api/auth/register",
        json={
            "username": "Paras Singh",
            "password": "secret123",
            "home_station_id": "UTTAM_NAGAR_WEST",
        },
    )
    assert reg.status_code == 201
    reg_data = reg.json()
    assert reg_data["user"]["name"] == "Paras Singh"
    assert reg_data["user"]["username"] == "paras singh"
    assert reg_data["user"]["home_station_id"] == "UTTAM_NAGAR_WEST"
    token = reg_data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Case-insensitive duplicate username returns 409 Conflict
    dup_reg = client.post(
        "/api/auth/register",
        json={
            "username": "PARAS  singh",
            "password": "anotherpassword",
            "home_station_id": "RAJIV_CHOWK",
        },
    )
    assert dup_reg.status_code == 409

    # Bad password login returns 401
    bad_login = client.post(
        "/api/auth/login",
        json={"username": "paras singh", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # 4. Valid case-insensitive login returns user + token
    good_login = client.post(
        "/api/auth/login",
        json={"username": "PARAS SINGH", "password": "secret123"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["id"] == reg_data["user"]["id"]
    assert good_login.json()["user"]["username"] == "paras singh"

    # 5. Update personal details, username, nearest station & password
    upd = client.patch(
        "/api/auth/me",
        headers=headers,
        json={
            "username": "paras_delhi",
            "name": "Paras S.",
            "home_station_id": "RAJOURI_GARDEN",
            "current_password": "secret123",
            "new_password": "newsecret456",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Paras S."
    assert upd.json()["username"] == "paras_delhi"
    assert upd.json()["home_station_id"] == "RAJOURI_GARDEN"

    # Old password fails after update, new password succeeds
    assert client.post("/api/auth/login", json={"username": "paras_delhi", "password": "secret123"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "paras_delhi", "password": "newsecret456"}).status_code == 200

    # 7. Save search history -> automatically populates saved_members (Previous Members)
    hist_res = client.post(
        "/api/user/history",
        headers=headers,
        json={
            "friends": [
                {"name": "Paras", "origin_station_id": "UTTAM_NAGAR_WEST"},
                {"name": "Angel", "origin_station_id": "NETAJI_SUBHASH_PLACE"},
            ],
            "destination_station_id": "RAJIV_CHOWK",
            "plan_title": "Paras & Angel meet at Kirti Nagar -> Rajiv Chowk",
            "total_detour_min": 4.2,
        },
    )
    assert hist_res.status_code == 200
    hist_payload = hist_res.json()
    assert hist_payload["history_item"]["destination_station_name"] == "Rajiv Chowk"
    member_names = {m["member_name"] for m in hist_payload["saved_members"]}
    assert member_names == {"Paras", "Angel"}

    # 8. Retrieve previous searches & previous members
    list_hist = client.get("/api/user/history", headers=headers)
    assert list_hist.status_code == 200
    assert len(list_hist.json()) == 1

    list_members = client.get("/api/user/members", headers=headers)
    assert list_members.status_code == 200
    assert len(list_members.json()) == 2

    # 9. Delete a saved member and history item
    first_member_id = list_members.json()[0]["id"]
    del_mem = client.delete(f"/api/user/members/{first_member_id}", headers=headers)
    assert del_mem.status_code == 200

    first_hist_id = list_hist.json()[0]["id"]
    del_hist = client.delete(f"/api/user/history/{first_hist_id}", headers=headers)
    assert del_hist.status_code == 200


def test_reach_buffer_suggest_destinations_and_live_rooms(tmp_path, monkeypatch):
    orig_db = backend_db.get_db_path()
    temp_db = tmp_path / "test_rooms_metro.db"
    shutil.copy2(orig_db, temp_db)
    monkeypatch.setenv("DB_PATH", str(temp_db))

    # 1. Reach buffer pushes merge clock / leave times accurately
    no_buf = client.post(
        "/api/meetup/progressive",
        json={
            "friends": [
                {"name": "A", "origin_station_id": "NETAJI_SUBHASH_PLACE", "reach_buffer_min": 0},
                {"name": "B", "origin_station_id": "UTTAM_NAGAR_WEST", "reach_buffer_min": 0},
            ],
            "destination_station_id": "RAJIV_CHOWK",
        },
    )
    with_buf = client.post(
        "/api/meetup/progressive",
        json={
            "friends": [
                {"name": "A", "origin_station_id": "NETAJI_SUBHASH_PLACE", "reach_buffer_min": 30},
                {"name": "B", "origin_station_id": "UTTAM_NAGAR_WEST", "reach_buffer_min": 0},
            ],
            "destination_station_id": "RAJIV_CHOWK",
        },
    )
    assert no_buf.status_code == 200
    assert with_buf.status_code == 200
    assert with_buf.json()[0]["total_arrival_clock_min"] > no_buf.json()[0]["total_arrival_clock_min"]
    a_itin = next(p for p in with_buf.json()[0]["person_itineraries"] if p["friend_name"] == "A")
    assert a_itin["reach_buffer_min"] == 30

    # 2. Suggest best destinations across vibes
    sug = client.post(
        "/api/meetup/suggest-destinations",
        json={
            "friends": [
                {"name": "A", "origin_station_id": "UTTAM_NAGAR_WEST"},
                {"name": "B", "origin_station_id": "NOIDA_SEC_18"},
            ],
            "vibe": "cafes",
            "max_results": 5,
        },
    )
    assert sug.status_code == 200
    options = sug.json()
    assert len(options) >= 1
    assert all("cafes" in opt["vibes"] or opt["is_interchange"] for opt in options)

    # 3. Live Meetup Room lifecycle (create -> get -> patch -> member join/GPS status -> remove)
    room_res = client.post(
        "/api/rooms",
        json={
            "host_name": "Paras",
            "client_id": "client_1",
            "origin_station_id": "UTTAM_NAGAR_WEST",
            "reach_buffer_min": 10,
            "destination_station_id": "RAJIV_CHOWK",
            "start_time": "18:30",
            "time_mode": "arrive",
            "target_arrival_time": "19:30",
            "latitude": 28.6219,
            "longitude": 77.0558,
            "nearest_station_id": "UTTAM_NAGAR_WEST",
            "nearest_station_distance_km": 2.0,
        },
    )
    assert room_res.status_code == 201
    room = room_res.json()
    code = room["room_code"]
    assert len(code) == 6
    assert room["time_mode"] == "arrive"
    assert room["target_arrival_time"] == "19:30"
    assert len(room["members"]) == 1
    assert room["members"][0]["nearest_station_id"] == "UTTAM_NAGAR_WEST"
    assert room["members"][0]["nearest_station_distance_km"] == 2.0

    join_res = client.post(
        f"/api/rooms/{code}/member",
        json={
            "client_id": "client_2",
            "member_name": "Sneha",
            "origin_station_id": "HAUZ_KHAS",
            "reach_buffer_min": 5,
            "status": "heading",
            "latitude": 28.5434,
            "longitude": 77.2067,
            "nearest_station_id": "HAUZ_KHAS",
            "nearest_station_distance_km": 0.4,
        },
    )
    assert join_res.status_code == 200
    assert len(join_res.json()["members"]) == 2
    sneha_row = next(m for m in join_res.json()["members"] if m["client_id"] == "client_2")
    assert sneha_row["latitude"] == 28.5434
    assert sneha_row["nearest_station_distance_km"] == 0.4

    fetched_room = client.get(f"/api/rooms/{code}")
    assert fetched_room.status_code == 200
    assert fetched_room.json()["time_mode"] == "arrive"
    assert fetched_room.json()["target_arrival_time"] == "19:30"

    upd_room = client.patch(
        f"/api/rooms/{code}",
        json={
            "destination_station_id": "MANDI_HOUSE",
            "time_mode": "depart",
            "target_arrival_time": "20:00",
        },
    )
    assert upd_room.status_code == 200
    assert upd_room.json()["destination_station_id"] == "MANDI_HOUSE"
    assert upd_room.json()["time_mode"] == "depart"
    assert upd_room.json()["target_arrival_time"] == "20:00"

    del_mem = client.delete(f"/api/rooms/{code}/member/client_2")
    assert del_mem.status_code == 200
    assert len(del_mem.json()["members"]) == 1

