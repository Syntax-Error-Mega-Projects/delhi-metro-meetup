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


def test_auth_register_login_profile_history_and_members(tmp_path, monkeypatch):
    # Copy metro.db into pytest tmp_path so tests never leave dummy accounts in db/metro.db
    orig_db = backend_db.get_db_path()
    temp_db = tmp_path / "test_metro.db"
    shutil.copy2(orig_db, temp_db)
    monkeypatch.setenv("DB_PATH", str(temp_db))

    # 1. Unauthenticated /me fails with 401
    unauth = client.get("/api/auth/me")
    assert unauth.status_code == 401

    # 2a. Register without OTP proof token is rejected (403)
    unverified_reg = client.post(
        "/api/auth/register",
        json={
            "name": "Paras Singh",
            "email": "paras@example.com",
            "phone": "9876543210",
            "password": "secret123",
            "home_station_id": "UTTAM_NAGAR_WEST",
            "verification_token": "forged.token",
        },
    )
    assert unverified_reg.status_code == 403

    # 2b. Request dual Email + Mobile OTP
    otp_req = client.post(
        "/api/auth/otp/request",
        json={
            "purpose": "register",
            "email": "paras@example.com",
            "phone": "9876543210",
        },
    )
    assert otp_req.status_code == 200
    otp_data = otp_req.json()
    cid = otp_data["challenge_id"]
    assert otp_data["delivery_mode"] == "preview"
    assert len(otp_data["preview_email_otp"]) == 6
    assert len(otp_data["preview_phone_otp"]) == 6

    # Wrong OTP fails and decrements attempts
    bad_verify = client.post(
        "/api/auth/otp/verify",
        json={"challenge_id": cid, "email_otp": "000000", "phone_otp": otp_data["preview_phone_otp"]},
    )
    assert bad_verify.status_code == 400
    assert "Email OTP is incorrect" in bad_verify.json()["detail"]

    # Correct Email + Mobile OTP returns single-use verification_token
    verify_res = client.post(
        "/api/auth/otp/verify",
        json={
            "challenge_id": cid,
            "email_otp": otp_data["preview_email_otp"],
            "phone_otp": otp_data["preview_phone_otp"],
        },
    )
    assert verify_res.status_code == 200
    ver_token = verify_res.json()["verification_token"]

    # Registering with mismatched mobile number rejects proof token
    mismatch_reg = client.post(
        "/api/auth/register",
        json={
            "name": "Paras Singh",
            "email": "paras@example.com",
            "phone": "9876543211",
            "password": "secret123",
            "home_station_id": "UTTAM_NAGAR_WEST",
            "verification_token": ver_token,
        },
    )
    assert mismatch_reg.status_code == 403

    # Register user with genuine Email + Mobile OTP proof
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Paras Singh",
            "email": "paras@example.com",
            "phone": "9876543210",
            "password": "secret123",
            "home_station_id": "UTTAM_NAGAR_WEST",
            "verification_token": ver_token,
        },
    )
    assert reg.status_code == 201
    reg_data = reg.json()
    assert reg_data["user"]["name"] == "Paras Singh"
    assert reg_data["user"]["email"] == "paras@example.com"
    assert reg_data["user"]["phone"] == "+919876543210"
    assert reg_data["user"]["email_verified"] is True
    assert reg_data["user"]["phone_verified"] is True
    assert reg_data["user"]["home_station_id"] == "UTTAM_NAGAR_WEST"
    token = reg_data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Duplicate email OTP request returns 409 Conflict
    dup_otp = client.post(
        "/api/auth/otp/request",
        json={"purpose": "register", "email": "PARAS@example.com", "phone": "9899999999"},
    )
    assert dup_otp.status_code == 409

    # 4. Forgot password via dual Email + Mobile OTP reset flow
    reset_otp = client.post(
        "/api/auth/otp/request",
        json={"purpose": "reset_password", "email": "paras@example.com", "phone": "9876543210"},
    )
    assert reset_otp.status_code == 200
    r_data = reset_otp.json()
    r_verify = client.post(
        "/api/auth/otp/verify",
        json={
            "challenge_id": r_data["challenge_id"],
            "email_otp": r_data["preview_email_otp"],
            "phone_otp": r_data["preview_phone_otp"],
        },
    )
    assert r_verify.status_code == 200
    reset_res = client.post(
        "/api/auth/reset-password",
        json={
            "email": "paras@example.com",
            "phone": "9876543210",
            "new_password": "newsecret456",
            "verification_token": r_verify.json()["verification_token"],
        },
    )
    assert reset_res.status_code == 200

    # Bad password login returns 401
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "paras@example.com", "password": "secret123"},
    )
    assert bad_login.status_code == 401

    # 5. Valid login with reset password returns token & verified flags
    good_login = client.post(
        "/api/auth/login",
        json={"email": "paras@example.com", "password": "newsecret456"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["id"] == reg_data["user"]["id"]
    assert good_login.json()["user"]["email_verified"] is True
    assert good_login.json()["user"]["phone_verified"] is True

    # 6. Update personal details & password
    upd = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"name": "Paras S.", "home_station_id": "RAJOURI_GARDEN"},
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Paras S."
    assert upd.json()["home_station_id"] == "RAJOURI_GARDEN"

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

