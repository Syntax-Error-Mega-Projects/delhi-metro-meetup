"""
Complete Delhi-NCR Metro, Rapid Metro, Aqua Line, Namo Bharat RRTS & Meerut Metro Dataset
Aligned with the August 2026 Delhi-NCR Metro Network Map.

Provides:
- STATIONS: All operational & Ph-IV / Ph-V(A) under-construction stations with schematic (map_x, map_y) coordinates.
- RAW_SEGMENTS: All bidirectional track segments (source, target, line, travel_time_min, distance_km, is_under_construction).
- PRESETS: Pre-configured meetup scenarios matching CONTRACT.md & verify_db.py.
"""

from typing import Dict, List, Tuple


def _lerp_pts(
    p1: Tuple[float, float], p2: Tuple[float, float], count: int
) -> List[Tuple[float, float]]:
    """Returns `count` evenly spaced points strictly between p1 and p2 (excluding endpoints)."""
    if count <= 0:
        return []
    pts: List[Tuple[float, float]] = []
    for i in range(1, count + 1):
        t = i / (count + 1)
        pts.append((round(p1[0] + (p2[0] - p1[0]) * t, 1), round(p1[1] + (p2[1] - p1[1]) * t, 1)))
    return pts


def _st(
    st_id: str,
    name: str,
    line: str,
    line_code: str,
    map_x: float,
    map_y: float,
    lat: float = 28.6139,
    lon: float = 77.2090,
    is_interchange: bool = False,
    is_under_construction: bool = False,
    label_pos: str = "N",
) -> dict:
    return {
        "id": st_id,
        "name": name,
        "line": line,
        "line_code": line_code,
        "is_interchange": is_interchange,
        "latitude": lat,
        "longitude": lon,
        "map_x": round(map_x, 1),
        "map_y": round(map_y, 1),
        "is_under_construction": is_under_construction,
        "label_pos": label_pos,
    }


def _build_dataset():
    stations_by_id: Dict[str, dict] = {}

    def add(s: dict):
        if s["id"] in stations_by_id:
            # Merge line info if already defined (interchange station)
            existing = stations_by_id[s["id"]]
            existing_lines = [x.strip() for x in existing["line"].split("/") if x.strip()]
            for ln in [x.strip() for x in s["line"].split("/") if x.strip()]:
                if ln not in existing_lines:
                    existing_lines.append(ln)
            existing["line"] = " / ".join(existing_lines)
            if len(existing_lines) > 1 or s["is_interchange"]:
                existing["is_interchange"] = True
            # If any operational line serves this station, it is operational
            if not s["is_under_construction"]:
                existing["is_under_construction"] = False
            return existing
        stations_by_id[s["id"]] = s
        return s

    # =========================================================================
    # CANONICAL INTERCHANGE ANCHOR COORDINATES (2600 x 2100 schematic canvas)
    # =========================================================================
    POS: Dict[str, Tuple[float, float]] = {
        # North / Northwest
        "RITHALA": (595, 560),
        "ROHINI": (690, 605),
        "MADHUBAN_CHOWK_RED": (786, 650),
        "MADHUBAN_CHOWK": (786, 616),
        "DEEPALI_CHOWK": (746, 678),
        "NETAJI_SUBHASH_PLACE": (920, 740),
        "INDERLOK": (1065, 820),
        "ASHOK_PARK_MAIN": (985, 920),
        "PUNJABI_BAGH_WEST": (892, 920),
        "PUNJABI_BAGH": (938, 920),
        "PEERAGARHI": (700, 920),
        "HAIDERPUR_BADLI_MOR": (1035, 385),
        "SAMAYPUR_BADLI": (990, 290),
        "MAJLIS_PARK": (1180, 440),
        "AZADPUR": (1160, 515),
        "KASHMERE_GATE": (1345, 820),
        "PULBANGASH": (1225, 820),
        "WELCOME": (1695, 820),
        "MAUJPUR_BABARPUR": (1760, 725),
        "SHIV_VIHAR": (1835, 580),
        "SHAHEED_STHAL": (2145, 820),

        # West / Southwest
        "BRIGADIER_HOSHIAR_SINGH": (70, 920),
        "DWARKA": (320, 1270),
        "DHANSA_BUS_STAND": (80, 1310),
        "JANAKPURI_WEST": (605, 1185),
        "KRISHNA_PARK_EXTN": (555, 1140),
        "RAJOURI_GARDEN": (855, 1100),
        "KIRTI_NAGAR": (985, 1085),
        "DWARKA_SEC_21": (450, 1525),
        "YASHOBHOOMI_DWARKA_SEC_25": (390, 1605),
        "IGI_AIRPORT": (605, 1485),
        "DELHI_AEROCITY": (770, 1445),
        "TERMINAL_1_IGI_AIRPORT": (770, 1370),
        "DHAULA_KUAN": (965, 1335),
        "DURGABAI_DESHMUKH_SOUTH_CAMPUS": (965, 1385),

        # Central Delhi
        "NABI_KARIM": (1212, 982),
        "RK_ASHRAM_MARG": (1210, 1085),
        "NEW_DELHI": (1280, 1005),
        "SHIVAJI_STADIUM": (1195, 1152),
        "RAJIV_CHOWK": (1280, 1085),
        "MANDI_HOUSE": (1410, 1085),
        "DELHI_GATE": (1410, 965),
        "INDRAPRASTHA": (1525, 1085),
        "CENTRAL_SECRETARIAT": (1280, 1205),
        "YAMUNA_BANK": (1615, 1085),

        # East / Noida / Vaishali
        "KARKARDUMA": (1870, 1015),
        "ANAND_VIHAR_ISBT": (1930, 1015),
        "VAISHALI": (2055, 1015),
        "MAYUR_VIHAR_I": (1725, 1225),
        "NEW_ASHOK_NAGAR": (1825, 1315),
        "BOTANICAL_GARDEN": (1965, 1445),
        "NOIDA_SEC_52": (2145, 1445),
        "NOIDA_SEC_51": (2145, 1495),
        "NOIDA_ELECTRONIC_CITY": (2330, 1345),
        "DEPOT_STATION_GREATER_NOIDA": (2440, 2040),

        # South / Southeast / Faridabad / Gurugram
        "DILLI_HAAT_INA": (1280, 1385),
        "LAJPAT_NAGAR": (1425, 1385),
        "SARAI_KALE_KHAN_NIZAMUDDIN": (1585, 1350),
        "SARAI_KALE_KHAN": (1630, 1350),
        "HAUZ_KHAS": (1280, 1525),
        "CHIRAG_DELHI": (1405, 1525),
        "KALKAJI_MANDIR": (1505, 1525),
        "KALINDI_KUNJ": (1675, 1560),
        "CHHATTARPUR": (1085, 1695),
        "SAKET_G_BLOCK": (1280, 1695),
        "TUGHLAKABAD": (1565, 1695),
        "RAJA_NAHAR_SINGH": (1565, 2035),
        "SIKANDERPUR": (890, 1815),
        "MILLENNIUM_CITY_CENTRE": (810, 1985),
    }

    # =========================================================================
    # 1. LINE 1: RED LINE (Rithala -> Shaheed Sthal) [Operational + Ph-IV U/C]
    # Aligned with Aug 2026 PDF: Rithala -> Rohini -> Madhuban Chowk (Red) -> Kohat Enclave
    # =========================================================================
    red_op_mid_pts = _lerp_pts(POS["NETAJI_SUBHASH_PLACE"], POS["INDERLOK"], 2)  # Keshav Puram, Kanhaiya Nagar
    red_op_old_pts = _lerp_pts(POS["INDERLOK"], POS["PULBANGASH"], 2)  # Shastri Nagar, Pratap Nagar
    red_op_east1_pts = _lerp_pts(POS["KASHMERE_GATE"], POS["WELCOME"], 2)  # Shastri Park, Seelampur
    red_op_east2_pts = _lerp_pts(POS["WELCOME"], POS["SHAHEED_STHAL"], 11)  # Shahdara .. Hindon River

    red_op_specs = [
        ("RITHALA", "Rithala", *POS["RITHALA"], 28.7207, 77.1071, False, "NE"),
        ("ROHINI", "Rohini", *POS["ROHINI"], 28.7110, 77.1200, False, "SW"),
        ("MADHUBAN_CHOWK_RED", "Madhuban Chowk", *POS["MADHUBAN_CHOWK_RED"], 28.7032, 77.1322, False, "E"),
        ("KOHAT_ENCLAVE", "Kohat Enclave", 856, 695, 28.6980, 77.1404, False, "NE"),
        ("NETAJI_SUBHASH_PLACE", "Netaji Subhash Place", *POS["NETAJI_SUBHASH_PLACE"], 28.6956, 77.1526, True, "SW"),
        ("KESHAV_PURAM", "Keshav Puram", *red_op_mid_pts[0], 28.6889, 77.1616, False, "NE"),
        ("KANHAIYA_NAGAR", "Kanhaiya Nagar", *red_op_mid_pts[1], 28.6826, 77.1646, False, "SW"),
        ("INDERLOK", "Inderlok", *POS["INDERLOK"], 28.6732, 77.1706, True, "N"),
        ("SHASTRI_NAGAR", "Shastri Nagar", *red_op_old_pts[0], 28.6700, 77.1817, False, "S"),
        ("PRATAP_NAGAR", "Pratap Nagar", *red_op_old_pts[1], 28.6667, 77.1987, False, "N"),
        ("PULBANGASH", "Pul Bangash", *POS["PULBANGASH"], 28.6664, 77.2073, True, "S"),
        ("TIS_HAZARI", "Tis Hazari", 1285, 820, 28.6672, 77.2165, False, "N"),
        ("KASHMERE_GATE", "Kashmere Gate", *POS["KASHMERE_GATE"], 28.6675, 77.2282, True, "NE"),
        ("SHASTRI_PARK", "Shastri Park", *red_op_east1_pts[0], 28.6680, 77.2500, False, "N"),
        ("SEELAMPUR", "Seelampur", *red_op_east1_pts[1], 28.6698, 77.2668, False, "S"),
        ("WELCOME", "Welcome", *POS["WELCOME"], 28.6718, 77.2776, True, "NW"),
        ("SHAHDARA", "Shahdara", *red_op_east2_pts[0], 28.6735, 77.2896, False, "S"),
        ("MANSAROVAR_PARK", "Mansarovar Park", *red_op_east2_pts[1], 28.6754, 77.3007, False, "N"),
        ("JHILMIL", "Jhilmil", *red_op_east2_pts[2], 28.6758, 77.3125, False, "S"),
        ("DILSHAD_GARDEN", "Dilshad Garden", *red_op_east2_pts[3], 28.6759, 77.3215, False, "N"),
        ("SHAHEED_NAGAR", "Shaheed Nagar", *red_op_east2_pts[4], 28.6766, 77.3396, False, "S"),
        ("RAJ_BAGH", "Raj Bagh", *red_op_east2_pts[5], 28.6776, 77.3502, False, "N"),
        ("MAJOR_MOHIT_SHARMA", "Major Mohit Sharma Rajendra Nagar", *red_op_east2_pts[6], 28.6778, 77.3627, False, "S"),
        ("SHYAM_PARK", "Shyam Park", *red_op_east2_pts[7], 28.6788, 77.3756, False, "N"),
        ("MOHAN_NAGAR", "Mohan Nagar", *red_op_east2_pts[8], 28.6785, 77.3863, False, "S"),
        ("ARTHALA", "Arthala", *red_op_east2_pts[9], 28.6769, 77.3991, False, "N"),
        ("HINDON_RIVER", "Hindon River", *red_op_east2_pts[10], 28.6777, 77.4117, False, "S"),
        ("SHAHEED_STHAL", "Shaheed Sthal (New Bus Adda)", *POS["SHAHEED_STHAL"], 28.6710, 77.4240, False, "N"),
    ]
    for idx, (sid, name, mx, my, lat, lon, inter, lp) in enumerate(red_op_specs):
        add(_st(sid, name, "Red Line", "RED", mx, my, lat, lon, inter, False, lp))

    # Red Line Ph-IV Extension: Rithala -> Nathupur [21 Under Construction per Aug 2026 PDF]
    red_uc_names = [
        ("ROHINI_SEC_25", "Rohini Sector-25", "W"),
        ("ROHINI_SEC_26", "Rohini Sector-26", "E"),
        ("ROHINI_SEC_31", "Rohini Sector-31", "W"),
        ("ROHINI_SEC_28", "Rohini Sector-28", "W"),
        ("ROHINI_SEC_29_30", "Rohini Sector-29, 30", "E"),
        ("ROHINI_SEC_35", "Rohini Sector-35", "W"),
        ("BARWALA", "Barwala", "E"),
        ("ROHINI_SEC_34", "Rohini Sector-34", "W"),
        ("BAWANA_IND_AREA_1_2", "Bawana Ind. Area-I Sector-1, 2", "W"),
        ("BAWANA_IND_AREA_3_4", "Bawana Ind. Area-I Sector-3, 4", "E"),
        ("NARELA_SEC_G8", "Narela Sector G-8", "W"),
        ("NARELA_SEC_G7", "Narela Sector G-7", "E"),
        ("NARELA_SEC_G6", "Narela Sector G-6", "W"),
        ("NARELA_DEPOT", "Narela Depot", "E"),
        ("NARELA_ANAJ_MANDI", "Narela Anaj Mandi", "W"),
        ("NARELA_SEC_A7", "Narela Sector A-7", "E"),
        ("NARELA_SEC_A1", "Narela Sector A-1", "W"),
        ("NARELA_SEC_A4", "Narela Sector A-4", "E"),
        ("NARELA_SEC_A5", "Narela Sector A-5", "E"),
        ("KUNDLI", "Kundli", "W"),
        ("NATHUPUR", "Nathupur", "E"),
    ]
    red_uc_coords = (
        _lerp_pts((595, 560), (455, 365), 7)
        + [(455, 365)]
        + _lerp_pts((455, 365), (565, 175), 6)
        + [(565, 175)]
        + _lerp_pts((565, 175), (865, 95), 5)
        + [(865, 95)]
    )
    for (sid, name, lp), (mx, my) in zip(red_uc_names, red_uc_coords):
        add(_st(sid, name, "Red Line", "RED", mx, my, 28.76, 77.08, False, True, lp))

    # =========================================================================
    # 2. LINE 2: YELLOW LINE (Samaypur Badli -> Millennium City Centre) [37 Op]
    # =========================================================================
    yel_top = _lerp_pts(POS["HAIDERPUR_BADLI_MOR"], POS["AZADPUR"], 2)  # Jahangirpuri, Adarsh Nagar
    yel_north = _lerp_pts(POS["AZADPUR"], POS["KASHMERE_GATE"], 5)  # Model Town .. Civil Lines
    yel_old = _lerp_pts(POS["KASHMERE_GATE"], POS["NEW_DELHI"], 2)  # Chandni Chowk, Chawri Bazar
    yel_mid1 = _lerp_pts(POS["CENTRAL_SECRETARIAT"], POS["DILLI_HAAT_INA"], 3)  # Udyog Bhawan .. Jor Bagh
    yel_mid2 = _lerp_pts(POS["DILLI_HAAT_INA"], POS["HAUZ_KHAS"], 2)  # AIIMS, Green Park
    yel_s1 = _lerp_pts(POS["HAUZ_KHAS"], POS["CHHATTARPUR"], 3)  # Malviya Nagar, Saket, Qutab Minar
    yel_s2 = _lerp_pts(POS["CHHATTARPUR"], POS["SIKANDERPUR"], 4)  # Sultanpur .. Guru Dronacharya
    yel_s3 = _lerp_pts(POS["SIKANDERPUR"], POS["MILLENNIUM_CITY_CENTRE"], 2)  # M.G. Road, IFFCO Chowk

    yellow_specs = [
        ("SAMAYPUR_BADLI", "Samaypur Badli", *POS["SAMAYPUR_BADLI"], 28.7456, 77.1384, False, "N"),
        ("ROHINI_SEC_18_19", "Rohini Sector 18, 19", 1012, 338, 28.7385, 77.1401, False, "W"),
        ("HAIDERPUR_BADLI_MOR", "Haiderpur Badli Mor", *POS["HAIDERPUR_BADLI_MOR"], 28.7342, 77.1511, True, "NE"),
        ("JAHANGIRPURI", "Jahangirpuri", *yel_top[0], 28.7259, 77.1627, False, "E"),
        ("ADARSH_NAGAR", "Adarsh Nagar", *yel_top[1], 28.7164, 77.1705, False, "W"),
        ("AZADPUR", "Azadpur", *POS["AZADPUR"], 28.7069, 77.1802, True, "E"),
        ("MODEL_TOWN", "Model Town", *yel_north[0], 28.7028, 77.1936, False, "W"),
        ("GTB_NAGAR", "Guru Tegh Bahadur Nagar", *yel_north[1], 28.6980, 77.2063, False, "E"),
        ("VISHWAVIDYALAYA", "Vishwavidyalaya", *yel_north[2], 28.6948, 77.2149, False, "W"),
        ("VIDHAN_SABHA", "Vidhan Sabha", *yel_north[3], 28.6880, 77.2215, False, "E"),
        ("CIVIL_LINES", "Civil Lines", *yel_north[4], 28.6776, 77.2248, False, "W"),
        ("KASHMERE_GATE", "Kashmere Gate", *POS["KASHMERE_GATE"], 28.6675, 77.2282, True, "NE"),
        ("CHANDNI_CHOWK", "Chandni Chowk", *yel_old[0], 28.6578, 77.2302, False, "E"),
        ("CHAWRI_BAZAR", "Chawri Bazar", *yel_old[1], 28.6493, 77.2264, False, "W"),
        ("NEW_DELHI", "New Delhi", *POS["NEW_DELHI"], 28.6415, 77.2215, True, "NE"),
        ("RAJIV_CHOWK", "Rajiv Chowk", *POS["RAJIV_CHOWK"], 28.6329, 77.2195, True, "NW"),
        ("PATEL_CHOWK", "Patel Chowk", 1280, 1145, 28.6229, 77.2139, False, "W"),
        ("CENTRAL_SECRETARIAT", "Central Secretariat", *POS["CENTRAL_SECRETARIAT"], 28.6147, 77.2119, True, "SW"),
        ("UDYOG_BHAWAN", "Udyog Bhawan", *yel_mid1[0], 28.6117, 77.2121, False, "E"),
        ("LOK_KALYAN_MARG", "Lok Kalyan Marg", *yel_mid1[1], 28.5973, 77.2108, False, "W"),
        ("JOR_BAGH", "Jor Bagh", *yel_mid1[2], 28.5871, 77.2121, False, "E"),
        ("DILLI_HAAT_INA", "Dilli Haat - INA", *POS["DILLI_HAAT_INA"], 28.5744, 77.2098, True, "NW"),
        ("AIIMS", "AIIMS", *yel_mid2[0], 28.5689, 77.2077, False, "E"),
        ("GREEN_PARK", "Green Park", *yel_mid2[1], 28.5597, 77.2068, False, "W"),
        ("HAUZ_KHAS", "Hauz Khas", *POS["HAUZ_KHAS"], 28.5494, 77.2036, True, "NW"),
        ("MALVIYA_NAGAR", "Malviya Nagar", *yel_s1[0], 28.5280, 77.2055, False, "E"),
        ("SAKET", "Saket", *yel_s1[1], 28.5205, 77.2014, False, "W"),
        ("QUTAB_MINAR", "Qutab Minar", *yel_s1[2], 28.5130, 77.1865, False, "NW"),
        ("CHHATTARPUR", "Chhattarpur", *POS["CHHATTARPUR"], 28.5067, 77.1749, True, "W"),
        ("SULTANPUR", "Sultanpur", *yel_s2[0], 28.4993, 77.1615, False, "E"),
        ("GHITORNI", "Ghitorni", *yel_s2[1], 28.4938, 77.1492, False, "W"),
        ("ARJAN_GARH", "Arjan Garh", *yel_s2[2], 28.4808, 77.1257, False, "E"),
        ("GURU_DRONACHARYA", "Guru Dronacharya", *yel_s2[3], 28.4820, 77.1023, False, "W"),
        ("SIKANDERPUR", "Sikanderpur", *POS["SIKANDERPUR"], 28.4817, 77.0926, True, "NW"),
        ("MG_ROAD", "M.G. Road", *yel_s3[0], 28.4796, 77.0801, False, "W"),
        ("IFFCO_CHOWK", "IFFCO Chowk", *yel_s3[1], 28.4721, 77.0724, False, "E"),
        ("MILLENNIUM_CITY_CENTRE", "Millennium City Centre Gurugram", *POS["MILLENNIUM_CITY_CENTRE"], 28.4593, 77.0726, False, "S"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in yellow_specs:
        add(_st(sid, name, "Yellow Line", "YELLOW", mx, my, lat, lon, inter, False, lp))

    # =========================================================================
    # 3. LINE 3 & 4: BLUE LINE MAIN [50] & VAISHALI BRANCH [7 new]
    # =========================================================================
    blue_dw = _lerp_pts(POS["DWARKA_SEC_21"], POS["DWARKA"], 7)  # Sec 8 .. Sec 14
    blue_w1 = _lerp_pts(POS["DWARKA"], POS["JANAKPURI_WEST"], 4)  # Dwarka Mor .. Uttam Nagar East
    blue_w2 = _lerp_pts(POS["JANAKPURI_WEST"], POS["RAJOURI_GARDEN"], 4)  # Janakpuri East .. Tagore Garden
    blue_w3 = _lerp_pts(POS["RAJOURI_GARDEN"], POS["KIRTI_NAGAR"], 2)  # Ramesh Nagar, Moti Nagar
    blue_c1 = _lerp_pts(POS["KIRTI_NAGAR"], POS["RK_ASHRAM_MARG"], 5)  # Shadipur .. Jhandewalan
    blue_n1 = _lerp_pts(POS["YAMUNA_BANK"], POS["MAYUR_VIHAR_I"], 1)  # Akshardham
    blue_n2 = _lerp_pts(POS["NEW_ASHOK_NAGAR"], POS["BOTANICAL_GARDEN"], 3)  # Noida Sec 15, 16, 18
    blue_n3 = _lerp_pts(POS["BOTANICAL_GARDEN"], POS["NOIDA_SEC_52"], 3)  # Golf Course, City Centre, Sec 34
    blue_n4 = _lerp_pts(POS["NOIDA_SEC_52"], POS["NOIDA_ELECTRONIC_CITY"], 3)  # Sec 61, 59, 62

    blue_specs = [
        ("DWARKA_SEC_21", "Dwarka Sector 21", *POS["DWARKA_SEC_21"], 28.5524, 77.0583, True, "S"),
        ("DWARKA_SEC_8", "Dwarka Sector 8", *blue_dw[0], 28.5658, 77.0671, False, "W"),
        ("DWARKA_SEC_9", "Dwarka Sector 9", *blue_dw[1], 28.5744, 77.0653, False, "E"),
        ("DWARKA_SEC_10", "Dwarka Sector 10", *blue_dw[2], 28.5811, 77.0574, False, "W"),
        ("DWARKA_SEC_11", "Dwarka Sector 11", *blue_dw[3], 28.5865, 77.0494, False, "E"),
        ("DWARKA_SEC_12", "Dwarka Sector 12", *blue_dw[4], 28.5923, 77.0405, False, "W"),
        ("DWARKA_SEC_13", "Dwarka Sector 13", *blue_dw[5], 28.5975, 77.0337, False, "E"),
        ("DWARKA_SEC_14", "Dwarka Sector 14", *blue_dw[6], 28.6022, 77.0259, False, "W"),
        ("DWARKA", "Dwarka - Kakrola", *POS["DWARKA"], 28.6156, 77.0220, True, "N"),
        ("DWARKA_MOR", "Dwarka Mor", *blue_w1[0], 28.6193, 77.0332, False, "S"),
        ("NAWADA", "Nawada", *blue_w1[1], 28.6203, 77.0451, False, "N"),
        ("UTTAM_NAGAR_WEST", "Uttam Nagar West", *blue_w1[2], 28.6219, 77.0558, False, "S"),
        ("UTTAM_NAGAR_EAST", "Uttam Nagar East", *blue_w1[3], 28.6248, 77.0653, False, "N"),
        ("JANAKPURI_WEST", "Janakpuri West", *POS["JANAKPURI_WEST"], 28.6294, 77.0782, True, "S"),
        ("JANAKPURI_EAST", "Janakpuri East", *blue_w2[0], 28.6329, 77.0867, False, "N"),
        ("TILAK_NAGAR", "Tilak Nagar", *blue_w2[1], 28.6365, 77.0965, False, "S"),
        ("SUBHASH_NAGAR", "Subhash Nagar", *blue_w2[2], 28.6404, 77.1049, False, "N"),
        ("TAGORE_GARDEN", "Tagore Garden", *blue_w2[3], 28.6438, 77.1128, False, "S"),
        ("RAJOURI_GARDEN", "Rajouri Garden", *POS["RAJOURI_GARDEN"], 28.6491, 77.1220, True, "NW"),
        ("RAMESH_NAGAR", "Ramesh Nagar", *blue_w3[0], 28.6528, 77.1316, False, "S"),
        ("MOTI_NAGAR", "Moti Nagar", *blue_w3[1], 28.6578, 77.1425, False, "N"),
        ("KIRTI_NAGAR", "Kirti Nagar", *POS["KIRTI_NAGAR"], 28.6558, 77.1511, True, "SE"),
        ("SHADIPUR", "Shadipur", *blue_c1[0], 28.6516, 77.1582, False, "N"),
        ("PATEL_NAGAR", "Patel Nagar", *blue_c1[1], 28.6451, 77.1693, False, "S"),
        ("RAJENDRA_PLACE", "Rajendra Place", *blue_c1[2], 28.6425, 77.1782, False, "N"),
        ("KAROL_BAGH", "Karol Bagh", *blue_c1[3], 28.6440, 77.1886, False, "S"),
        ("JHANDEWALAN", "Jhandewalan", *blue_c1[4], 28.6443, 77.1999, False, "N"),
        ("RK_ASHRAM_MARG", "Ramakrishna Ashram Marg", *POS["RK_ASHRAM_MARG"], 28.6392, 77.2085, True, "S"),
        ("RAJIV_CHOWK", "Rajiv Chowk", *POS["RAJIV_CHOWK"], 28.6329, 77.2195, True, "NW"),
        ("BARAKHAMBA_ROAD", "Barakhamba Road", 1345, 1085, 28.6298, 77.2242, False, "N"),
        ("MANDI_HOUSE", "Mandi House", *POS["MANDI_HOUSE"], 28.6247, 77.2312, True, "NE"),
        ("SUPREME_COURT", "Supreme Court", 1468, 1085, 28.6235, 77.2427, False, "S"),
        ("INDRAPRASTHA", "Indraprastha", *POS["INDRAPRASTHA"], 28.6203, 77.2496, True, "N"),
        ("YAMUNA_BANK", "Yamuna Bank", *POS["YAMUNA_BANK"], 28.6233, 77.2679, True, "NE"),
        ("AKSHARDHAM", "Akshardham", *blue_n1[0], 28.6181, 77.2794, False, "SW"),
        ("MAYUR_VIHAR_I", "Mayur Vihar-I", *POS["MAYUR_VIHAR_I"], 28.6046, 77.2893, True, "NE"),
        ("MAYUR_VIHAR_EXTN", "Mayur Vihar Extension (Shree Ram Mandir)", 1775, 1270, 28.5942, 77.2946, False, "SW"),
        ("NEW_ASHOK_NAGAR", "New Ashok Nagar", *POS["NEW_ASHOK_NAGAR"], 28.5890, 77.3020, True, "SW"),
        ("NOIDA_SEC_15", "Noida Sector 15", *blue_n2[0], 28.5850, 77.3113, False, "NE"),
        ("NOIDA_SEC_16", "Noida Sector 16", *blue_n2[1], 28.5786, 77.3174, False, "SW"),
        ("NOIDA_SEC_18", "Noida Sector 18", *blue_n2[2], 28.5708, 77.3261, False, "NE"),
        ("BOTANICAL_GARDEN", "Botanical Garden", *POS["BOTANICAL_GARDEN"], 28.5641, 77.3342, True, "S"),
        ("GOLF_COURSE", "Golf Course", *blue_n3[0], 28.5671, 77.3458, False, "N"),
        ("NOIDA_CITY_CENTRE", "Noida City Centre", *blue_n3[1], 28.5747, 77.3560, False, "S"),
        ("NOIDA_SEC_34", "Noida Sector 34", *blue_n3[2], 28.5805, 77.3627, False, "N"),
        ("NOIDA_SEC_52", "Noida Sector 52", *POS["NOIDA_SEC_52"], 28.5895, 77.3658, True, "N"),
        ("NOIDA_SEC_61", "Noida Sector 61", *blue_n4[0], 28.5975, 77.3694, False, "NW"),
        ("NOIDA_SEC_59", "Noida Sector 59", *blue_n4[1], 28.6064, 77.3728, False, "SE"),
        ("NOIDA_SEC_62", "Noida Sector 62", *blue_n4[2], 28.6177, 77.3755, False, "NW"),
        ("NOIDA_ELECTRONIC_CITY", "Noida Electronic City", *POS["NOIDA_ELECTRONIC_CITY"], 28.6288, 77.3765, False, "SE"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in blue_specs:
        add(_st(sid, name, "Blue Line", "BLUE", mx, my, lat, lon, inter, False, lp))

    # Blue Line Branch (Yamuna Bank -> Vaishali)
    bb_pts1 = _lerp_pts(POS["YAMUNA_BANK"], POS["KARKARDUMA"], 3)  # Laxmi Nagar, Nirman Vihar, Preet Vihar
    bb_specs = [
        ("YAMUNA_BANK", "Yamuna Bank", *POS["YAMUNA_BANK"], 28.6233, 77.2679, True, "NE"),
        ("LAXMI_NAGAR", "Laxmi Nagar", *bb_pts1[0], 28.6306, 77.2774, False, "N"),
        ("NIRMAN_VIHAR", "Nirman Vihar", *bb_pts1[1], 28.6365, 77.2868, False, "S"),
        ("PREET_VIHAR", "Preet Vihar", *bb_pts1[2], 28.6416, 77.2953, False, "N"),
        ("KARKARDUMA", "Karkarduma", *POS["KARKARDUMA"], 28.6486, 77.3037, True, "NW"),
        ("ANAND_VIHAR_ISBT", "Anand Vihar ISBT", *POS["ANAND_VIHAR_ISBT"], 28.6469, 77.3160, True, "SE"),
        ("KAUSHAMBI", "Kaushambi", 1995, 1015, 28.6454, 77.3243, False, "N"),
        ("VAISHALI", "Vaishali", *POS["VAISHALI"], 28.6499, 77.3397, False, "S"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in bb_specs:
        add(_st(sid, name, "Blue Line Branch", "BLUE_BRANCH", mx, my, lat, lon, inter, False, lp))

    # =========================================================================
    # 4. LINE 5: GREEN LINE (Brigadier Hoshiar Singh <-> Inderlok / Kirti Nagar)
    # =========================================================================
    gr_w = _lerp_pts(POS["BRIGADIER_HOSHIAR_SINGH"], POS["PEERAGARHI"], 12)  # Bahadurgarh City .. Udyog Nagar
    gr_e = _lerp_pts(POS["PEERAGARHI"], POS["PUNJABI_BAGH_WEST"], 4)  # Paschim Vihar West, East, Madipur, Shivaji Park
    green_specs = [
        ("BRIGADIER_HOSHIAR_SINGH", "Brigadier Hoshiar Singh", *POS["BRIGADIER_HOSHIAR_SINGH"], 28.6873, 76.9208, False, "S"),
        ("BAHADURGARH_CITY", "Bahadurgarh City", *gr_w[0], 28.6908, 76.9355, False, "N"),
        ("PANDIT_SHREE_RAM_SHARMA", "Pandit Shree Ram Sharma", *gr_w[1], 28.6933, 76.9499, False, "S"),
        ("TIKRI_BORDER", "Tikri Border", *gr_w[2], 28.6881, 76.9607, False, "N"),
        ("TIKRI_KALAN", "Tikri Kalan", *gr_w[3], 28.6869, 76.9766, False, "S"),
        ("GHEVRA", "Ghevra Metro Station", *gr_w[4], 28.6845, 76.9937, False, "N"),
        ("MUNDKA_INDUSTRIAL_AREA", "Mundka Industrial Area", *gr_w[5], 28.6834, 77.0124, False, "S"),
        ("MUNDKA", "Mundka", *gr_w[6], 28.6828, 77.0305, False, "N"),
        ("RAJDHANI_PARK", "Rajdhani Park", *gr_w[7], 28.6824, 77.0439, False, "S"),
        ("NANGLOI_RAILWAY_STATION", "Nangloi Railway Station", *gr_w[8], 28.6822, 77.0563, False, "N"),
        ("NANGLOI", "Nangloi", *gr_w[9], 28.6824, 77.0648, False, "S"),
        ("MAHARAJA_SURAJMAL_STADIUM", "Maharaja Surajmal Stadium", *gr_w[10], 28.6820, 77.0748, False, "N"),
        ("UDYOG_NAGAR", "Udyog Nagar", *gr_w[11], 28.6810, 77.0815, False, "S"),
        ("PEERAGARHI", "Peeragarhi", *POS["PEERAGARHI"], 28.6798, 77.0928, True, "SW"),
        ("PASCHIM_VIHAR_WEST", "Paschim Vihar West", *gr_e[0], 28.6787, 77.1023, False, "N"),
        ("PASCHIM_VIHAR_EAST", "Paschim Vihar East", *gr_e[1], 28.6774, 77.1126, False, "S"),
        ("MADIPUR", "Madipur", *gr_e[2], 28.6765, 77.1194, False, "N"),
        ("SHIVAJI_PARK", "Shivaji Park", *gr_e[3], 28.6750, 77.1303, False, "S"),
        ("PUNJABI_BAGH_WEST", "Punjabi Bagh West", *POS["PUNJABI_BAGH_WEST"], 28.6746, 77.1436, True, "NW"),
        ("PUNJABI_BAGH", "Punjabi Bagh", *POS["PUNJABI_BAGH"], 28.6731, 77.1459, False, "S"),
        ("ASHOK_PARK_MAIN", "Ashok Park Main", *POS["ASHOK_PARK_MAIN"], 28.6716, 77.1553, True, "S"),
        ("SATGURU_RAM_SINGH_MARG", "Satguru Ram Singh Marg", 985, 1002, 28.6623, 77.1573, False, "E"),
        ("KIRTI_NAGAR", "Kirti Nagar", *POS["KIRTI_NAGAR"], 28.6558, 77.1511, True, "SE"),
        ("INDERLOK", "Inderlok", *POS["INDERLOK"], 28.6732, 77.1706, True, "N"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in green_specs:
        add(_st(sid, name, "Green Line", "GREEN", mx, my, lat, lon, inter, False, lp))

    # Green Line Ph-IV Under Construction: Inderlok -> Indraprastha [10 stations per Aug 2026 PDF]
    gr_uc1 = _lerp_pts(POS["INDERLOK"], (1162, 982), 3)  # Daya Basti, Sarai Rohilla, Ajmal Khan Park
    green_uc_specs = [
        ("DAYA_BASTI", "Daya Basti", *gr_uc1[0], 28.665, 77.175, False, "SW"),
        ("SARAI_ROHILLA", "Sarai Rohilla", *gr_uc1[1], 28.660, 77.185, False, "NE"),
        ("AJMAL_KHAN_PARK", "Ajmal Khan Park", *gr_uc1[2], 28.654, 77.198, False, "SW"),
        ("JHANDEWALAN_MANDIR", "Jhandewalan Mandir", 1162, 982, 28.647, 77.204, False, "SW"),
        ("NABI_KARIM", "Nabi Karim", *POS["NABI_KARIM"], 28.649, 77.211, True, "S"),
        ("DELHI_GATE", "Delhi Gate", *POS["DELHI_GATE"], 28.638, 77.241, True, "NE"),
        ("DELHI_SACHIVALAYA_IG_STADIUM", "Delhi Sachivalaya - I.G. Stadium", 1475, 1020, 28.628, 77.248, False, "NE"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in green_uc_specs:
        is_uc = sid != "DELHI_GATE"
        add(_st(sid, name, "Green Line", "GREEN", mx, my, lat, lon, inter, is_uc, lp))
    add(_st("NEW_DELHI", "New Delhi", "Green Line", "GREEN", *POS["NEW_DELHI"], 28.6415, 77.2215, True, False, "NE"))

    # =========================================================================
    # 5. LINE 6: VIOLET LINE (Kashmere Gate -> Raja Nahar Singh) [34 Op]
    # =========================================================================
    vio_n = _lerp_pts(POS["KASHMERE_GATE"], POS["DELHI_GATE"], 2)  # Lal Quila, Jama Masjid
    vio_m = _lerp_pts(POS["CENTRAL_SECRETARIAT"], POS["LAJPAT_NAGAR"], 3)  # Khan Market, JLN Stadium, Jangpura
    vio_s1 = _lerp_pts(POS["LAJPAT_NAGAR"], POS["KALKAJI_MANDIR"], 3)  # Moolchand, Kailash Colony, Nehru Place
    vio_s2 = _lerp_pts(POS["KALKAJI_MANDIR"], POS["TUGHLAKABAD"], 5)  # Govind Puri .. Mohan Estate
    vio_s3 = _lerp_pts(POS["TUGHLAKABAD"], POS["RAJA_NAHAR_SINGH"], 11)  # Badarpur Border .. Sant Surdas (Sihi)

    violet_specs = [
        ("LAL_QUILA", "Lal Quila", *vio_n[0], 28.6556, 77.2382, False, "E"),
        ("JAMA_MASJID", "Jama Masjid", *vio_n[1], 28.6507, 77.2377, False, "W"),
        ("DELHI_GATE", "Delhi Gate", *POS["DELHI_GATE"], 28.6387, 77.2407, True, "E"),
        ("ITO", "ITO", 1410, 1025, 28.6285, 77.2410, False, "E"),
        ("MANDI_HOUSE", "Mandi House", *POS["MANDI_HOUSE"], 28.6247, 77.2312, True, "NE"),
        ("JANPATH", "Janpath", 1345, 1145, 28.6251, 77.2194, False, "SE"),
        ("CENTRAL_SECRETARIAT", "Central Secretariat", *POS["CENTRAL_SECRETARIAT"], 28.6147, 77.2119, True, "SW"),
        ("KHAN_MARKET", "Khan Market", *vio_m[0], 28.6001, 77.2270, False, "NE"),
        ("JLN_STADIUM", "JLN Stadium", *vio_m[1], 28.5904, 77.2337, False, "SW"),
        ("JANGPURA", "Jangpura", *vio_m[2], 28.5844, 77.2375, False, "NE"),
        ("LAJPAT_NAGAR", "Lajpat Nagar", *POS["LAJPAT_NAGAR"], 28.5708, 77.2366, True, "NE"),
        ("MOOLCHAND", "Moolchand", *vio_s1[0], 28.5643, 77.2341, False, "SW"),
        ("KAILASH_COLONY", "Kailash Colony", *vio_s1[1], 28.5554, 77.2419, False, "NE"),
        ("NEHRU_PLACE", "Nehru Place", *vio_s1[2], 28.5515, 77.2517, False, "SW"),
        ("KALKAJI_MANDIR", "Kalkaji Mandir", *POS["KALKAJI_MANDIR"], 28.5502, 77.2582, True, "NE"),
        ("GOVIND_PURI", "Govind Puri", *vio_s2[0], 28.5446, 77.2636, False, "SW"),
        ("HARKESH_NAGAR_OKHLA", "Harkesh Nagar Okhla", *vio_s2[1], 28.5404, 77.2755, False, "NE"),
        ("JASOLA_APOLLO", "Jasola Apollo", *vio_s2[2], 28.5382, 77.2833, False, "SW"),
        ("SARITA_VIHAR", "Sarita Vihar", *vio_s2[3], 28.5284, 77.2882, False, "NE"),
        ("MOHAN_ESTATE", "Mohan Estate", *vio_s2[4], 28.5197, 77.2946, False, "SW"),
        ("TUGHLAKABAD", "Tughlakabad", *POS["TUGHLAKABAD"], 28.5020, 77.2995, True, "E"),
        ("BADARPUR_BORDER", "Badarpur Border", *vio_s3[0], 28.4938, 77.3021, False, "W"),
        ("SARAI", "Sarai", *vio_s3[1], 28.4774, 77.3077, False, "E"),
        ("NHPC_CHOWK", "NHPC Chowk", *vio_s3[2], 28.4660, 77.3095, False, "W"),
        ("MEWALA_MAHARAJPUR", "Mewala Maharajpur", *vio_s3[3], 28.4567, 77.3106, False, "E"),
        ("SECTOR_28_FARIDABAD", "Sector 28", *vio_s3[4], 28.4453, 77.3109, False, "W"),
        ("BADKAL_MOR", "Badkal Mor", *vio_s3[5], 28.4316, 77.3116, False, "E"),
        ("OLD_FARIDABAD", "Old Faridabad", *vio_s3[6], 28.4190, 77.3125, False, "W"),
        ("NEELAM_CHOWK_AJRONDA", "Neelam Chowk Ajronda", *vio_s3[7], 28.4041, 77.3137, False, "E"),
        ("BATA_CHOWK", "Bata Chowk", *vio_s3[8], 28.3936, 77.3139, False, "W"),
        ("ESCORTS_MUJESAR", "Escorts Mujesar", *vio_s3[9], 28.3773, 77.3143, False, "E"),
        ("SANT_SURDAS_SIHI", "Sant Surdas (Sihi)", *vio_s3[10], 28.3563, 77.3144, False, "W"),
        ("RAJA_NAHAR_SINGH", "Raja Nahar Singh", *POS["RAJA_NAHAR_SINGH"], 28.3411, 77.3144, False, "S"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in violet_specs:
        add(_st(sid, name, "Violet Line", "VIOLET", mx, my, lat, lon, inter, False, lp))

    # =========================================================================
    # 6. LINE 7: PINK LINE (Orbital Ring + Shiv Vihar Spur) [46 stations]
    # =========================================================================
    pk_w1 = _lerp_pts(POS["AZADPUR"], POS["NETAJI_SUBHASH_PLACE"], 1)  # Shalimar Bagh
    pk_w2 = _lerp_pts(POS["NETAJI_SUBHASH_PLACE"], POS["PUNJABI_BAGH_WEST"], 1)  # Shakurpur
    pk_w3 = _lerp_pts(POS["PUNJABI_BAGH_WEST"], POS["RAJOURI_GARDEN"], 1)  # ESI - Basaidarapur
    pk_w4 = _lerp_pts(POS["RAJOURI_GARDEN"], POS["DURGABAI_DESHMUKH_SOUTH_CAMPUS"], 3)  # Mayapuri, Naraina Vihar, Delhi Cantt
    pk_s1 = _lerp_pts(POS["DURGABAI_DESHMUKH_SOUTH_CAMPUS"], POS["DILLI_HAAT_INA"], 3)  # Moti Bagh, Bhikaji, Sarojini
    pk_s2 = _lerp_pts(POS["DILLI_HAAT_INA"], POS["LAJPAT_NAGAR"], 1)  # South Extension
    pk_s3 = _lerp_pts(POS["LAJPAT_NAGAR"], POS["SARAI_KALE_KHAN_NIZAMUDDIN"], 2)  # Vinobapuri, Ashram
    pk_e1 = _lerp_pts(POS["MAYUR_VIHAR_I"], POS["ANAND_VIHAR_ISBT"], 5)  # MV Pkt-1 .. IP Extn
    pk_e2 = _lerp_pts(POS["KARKARDUMA"], POS["WELCOME"], 3)  # Karkarduma Court, Krishna Nagar, East Azad Nagar
    pk_e3 = _lerp_pts(POS["WELCOME"], POS["MAUJPUR_BABARPUR"], 1)  # Jaffrabad
    pk_spur = _lerp_pts(POS["MAUJPUR_BABARPUR"], POS["SHIV_VIHAR"], 2)  # Gokulpuri, Johri Enclave
    # Northern Ring Arc: Maujpur-Babarpur -> (1620, 560) -> (1400, 490) -> Majlis Park
    pk_ring1 = _lerp_pts(POS["MAUJPUR_BABARPUR"], (1515, 535), 4)  # Yamuna Vihar, Bhajanpura, Khajuri Khas, Sonia Vihar
    pk_ring2 = _lerp_pts((1515, 535), POS["MAJLIS_PARK"], 3)  # Jagatpur Village, Jharoda Majra, Burari (with Soorghat at pivot)

    pink_specs = [
        ("MAJLIS_PARK", "Majlis Park", *POS["MAJLIS_PARK"], 28.7244, 77.1819, True, "N", False),
        ("AZADPUR", "Azadpur", *POS["AZADPUR"], 28.7069, 77.1802, True, "E", False),
        ("SHALIMAR_BAGH", "Shalimar Bagh", *pk_w1[0], 28.7019, 77.1670, False, "NW", False),
        ("NETAJI_SUBHASH_PLACE", "Netaji Subhash Place", *POS["NETAJI_SUBHASH_PLACE"], 28.6956, 77.1526, True, "SW", False),
        ("SHAKURPUR", "Shakurpur", *pk_w2[0], 28.6881, 77.1453, False, "W", False),
        ("PUNJABI_BAGH_WEST", "Punjabi Bagh West", *POS["PUNJABI_BAGH_WEST"], 28.6746, 77.1436, True, "NW", False),
        ("ESI_BASAIDARAPUR", "ESI - Basaidarapur", *pk_w3[0], 28.6591, 77.1338, False, "W", False),
        ("RAJOURI_GARDEN", "Rajouri Garden", *POS["RAJOURI_GARDEN"], 28.6491, 77.1220, True, "NW", False),
        ("MAYAPURI", "Mayapuri", *pk_w4[0], 28.6373, 77.1235, False, "W", False),
        ("NARAINA_VIHAR", "Naraina Vihar", *pk_w4[1], 28.6257, 77.1363, False, "SW", False),
        ("DELHI_CANTT", "Delhi Cantt.", *pk_w4[2], 28.6075, 77.1422, False, "W", False),
        ("DURGABAI_DESHMUKH_SOUTH_CAMPUS", "Durgabai Deshmukh South Campus", *POS["DURGABAI_DESHMUKH_SOUTH_CAMPUS"], 28.5892, 77.1610, True, "SW", False),
        ("MOTI_BAGH", "Sir M. Vishweshwaraiah Moti Bagh", *pk_s1[0], 28.5792, 77.1753, False, "S", False),
        ("BHIKAJI_CAMA_PLACE", "Bhikaji Cama Place", *pk_s1[1], 28.5679, 77.1871, False, "N", False),
        ("SAROJINI_NAGAR", "Sarojini Nagar", *pk_s1[2], 28.5742, 77.1950, False, "S", False),
        ("DILLI_HAAT_INA", "Dilli Haat - INA", *POS["DILLI_HAAT_INA"], 28.5744, 77.2098, True, "NW", False),
        ("SOUTH_EXTENSION", "South Extension", *pk_s2[0], 28.5681, 77.2212, False, "S", False),
        ("LAJPAT_NAGAR", "Lajpat Nagar", *POS["LAJPAT_NAGAR"], 28.5708, 77.2366, True, "NE", False),
        ("VINOBAPURI", "Vinobapuri", *pk_s3[0], 28.5672, 77.2485, False, "S", False),
        ("ASHRAM", "Ashram", *pk_s3[1], 28.5750, 77.2584, False, "NW", False),
        ("SARAI_KALE_KHAN_NIZAMUDDIN", "Sarai Kale Khan - Nizamuddin", *POS["SARAI_KALE_KHAN_NIZAMUDDIN"], 28.5894, 77.2564, True, "NW", False),
        ("MAYUR_VIHAR_I", "Mayur Vihar-I", *POS["MAYUR_VIHAR_I"], 28.6046, 77.2893, True, "NE", False),
        ("MAYUR_VIHAR_POCKET_1", "Mayur Vihar Pocket-1", *pk_e1[0], 28.6063, 77.2966, False, "NW", False),
        ("TRILOKPURI_SANJAY_LAKE", "Trilokpuri - Sanjay Lake", *pk_e1[1], 28.6137, 77.3081, False, "SE", False),
        ("EAST_VINOD_NAGAR", "East Vinod Nagar - Mayur Vihar-II", *pk_e1[2], 28.6203, 77.3065, False, "NW", False),
        ("MANDAWALI_WEST_VINOD_NAGAR", "Mandawali - West Vinod Nagar", *pk_e1[3], 28.6248, 77.3046, False, "SE", False),
        ("IP_EXTENSION", "I.P. Extension", *pk_e1[4], 28.6317, 77.3040, False, "NW", False),
        ("ANAND_VIHAR_ISBT", "Anand Vihar ISBT", *POS["ANAND_VIHAR_ISBT"], 28.6469, 77.3160, True, "SE", False),
        ("KARKARDUMA", "Karkarduma", *POS["KARKARDUMA"], 28.6486, 77.3037, True, "NW", False),
        ("KARKARDUMA_COURT", "Karkarduma Court", *pk_e2[0], 28.6540, 77.2952, False, "E", False),
        ("KRISHNA_NAGAR", "Krishna Nagar", *pk_e2[1], 28.6596, 77.2893, False, "W", False),
        ("EAST_AZAD_NAGAR", "East Azad Nagar", *pk_e2[2], 28.6657, 77.2839, False, "E", False),
        ("WELCOME", "Welcome", *POS["WELCOME"], 28.6718, 77.2776, True, "NW", False),
        ("JAFFRABAD", "Jaffrabad", *pk_e3[0], 28.6819, 77.2768, False, "E", False),
        ("MAUJPUR_BABARPUR", "Maujpur - Babarpur", *POS["MAUJPUR_BABARPUR"], 28.6919, 77.2777, True, "E", False),
        # Spur to Shiv Vihar
        ("GOKULPURI", "Gokulpuri", *pk_spur[0], 28.7024, 77.2862, False, "E", False),
        ("JOHRI_ENCLAVE", "Johri Enclave", *pk_spur[1], 28.7112, 77.2877, False, "W", False),
        ("SHIV_VIHAR", "Shiv Vihar", *POS["SHIV_VIHAR"], 28.7118, 77.2882, False, "N", False),
        # Northern Loop closure (Maujpur-Babarpur -> Majlis Park)
        ("YAMUNA_VIHAR", "Yamuna Vihar", *pk_ring1[0], 28.7031, 77.2720, False, "SW", False),
        ("BHAJANPURA", "Bhajanpura", *pk_ring1[1], 28.7064, 77.2584, False, "N", False),
        ("KHAJURI_KHAS", "Khajuri Khas", *pk_ring1[2], 28.7119, 77.2465, False, "S", False),
        ("SONIA_VIHAR", "Nanaksar - Sonia Vihar", *pk_ring1[3], 28.7200, 77.2350, False, "N", True),
        ("SOORGHAT", "Soorghat", 1515, 535, 28.7250, 77.2210, False, "N", False),
        ("JAGATPUR_VILLAGE", "Jagatpur - Wazirabad", *pk_ring2[0], 28.7310, 77.2090, False, "S", False),
        ("JHARODA_MAJRA", "Jharoda Majra", *pk_ring2[1], 28.7340, 77.1970, False, "N", False),
        ("BURARI", "Burari", *pk_ring2[2], 28.7310, 77.1880, False, "S", False),
    ]
    for sid, name, mx, my, lat, lon, inter, lp, uc in pink_specs:
        add(_st(sid, name, "Pink Line", "PINK", mx, my, lat, lon, inter, uc, lp))

    # =========================================================================
    # 7. LINE 8: MAGENTA LINE (Botanical Garden -> Majlis Park + Central Vista)
    # =========================================================================
    mg_se = _lerp_pts(POS["BOTANICAL_GARDEN"], POS["KALKAJI_MANDIR"], 7)  # Okhla Bird Sanctuary .. Okhla NSIC
    mg_s1 = _lerp_pts(POS["KALKAJI_MANDIR"], POS["CHIRAG_DELHI"], 2)  # Nehru Enclave, Greater Kailash
    mg_s2 = _lerp_pts(POS["CHIRAG_DELHI"], POS["HAUZ_KHAS"], 1)  # Panchsheel Park
    mg_sw1 = _lerp_pts(POS["HAUZ_KHAS"], POS["TERMINAL_1_IGI_AIRPORT"], 5)  # IIT .. Shankar Vihar
    mg_sw2 = _lerp_pts(POS["TERMINAL_1_IGI_AIRPORT"], POS["JANAKPURI_WEST"], 4)  # Sadar Bazar Cantt .. Dabri Mor
    # West Gap (Under Construction): Krishna Park Extn -> Peeragarhi -> Mangol Puri -> Pushpanjali -> Deepali Chowk
    mg_uc_w1 = _lerp_pts(POS["KRISHNA_PARK_EXTN"], POS["PEERAGARHI"], 2)  # Keshopur, Paschim Vihar
    mg_uc_w2 = _lerp_pts(POS["PEERAGARHI"], POS["DEEPALI_CHOWK"], 3)  # Mangol Puri, Mangolpur Kalan, Pushpanjali
    # North Operational: Deepali Chowk -> Madhuban Chowk (Magenta) -> Haiderpur Badli Mor -> Majlis Park
    mg_n1 = _lerp_pts(POS["MADHUBAN_CHOWK"], POS["HAIDERPUR_BADLI_MOR"], 2)  # Uttari Pitampura, Haiderpur Village
    mg_n2 = _lerp_pts(POS["HAIDERPUR_BADLI_MOR"], POS["MAJLIS_PARK"], 1)  # Bhalaswa
    # North-Central Under Construction: Azadpur -> Pulbangash -> Nabi Karim -> RK Ashram Marg
    mg_uc_c1 = _lerp_pts(POS["AZADPUR"], POS["PULBANGASH"], 3)  # Ashok Vihar, Nanak Piao-Derawal Nagar, Ghanta Ghar
    mg_uc_c2 = _lerp_pts(POS["PULBANGASH"], POS["NABI_KARIM"], 1)  # Sadar Bazar Metro Station
    # Central Vista Ph-V(A): Shivaji Stadium -> Central Secretariat -> Bharat Mandapam -> Indraprastha
    mg_cv_pre = _lerp_pts(POS["SHIVAJI_STADIUM"], POS["CENTRAL_SECRETARIAT"], 2)  # Yuge Yugeen Bharat, Seva Teerth
    mg_cv_post = [
        (1325, 1205),  # CCS Building
        (1375, 1185),  # War Memorial - High Court
        (1425, 1165),  # India Gate
        (1472, 1138),  # Baroda House
        (1505, 1112),  # Bharat Mandapam
    ]

    magenta_specs = [
        ("OKHLA_BIRD_SANCTUARY", "Okhla Bird Sanctuary", *mg_se[0], 28.5554, 77.3263, False, "NW", False),
        ("KALINDI_KUNJ", "Kalindi Kunj", *POS["KALINDI_KUNJ"], 28.5453, 77.3095, True, "SE", False),
        ("JASOLA_VIHAR_SHAHEEN_BAGH", "Jasola Vihar Shaheen Bagh", *mg_se[2], 28.5441, 77.2961, False, "NW", False),
        ("OKHLA_VIHAR", "Okhla Vihar", *mg_se[3], 28.5535, 77.2913, False, "SE", False),
        ("JAMIA_MILLIA_ISLAMIA", "Jamia Millia Islamia", *mg_se[4], 28.5620, 77.2804, False, "NW", False),
        ("SUKHDEV_VIHAR", "Sukhdev Vihar", *mg_se[5], 28.5628, 77.2704, False, "SE", False),
        ("OKHLA_NSIC", "Okhla NSIC", *mg_se[6], 28.5546, 77.2651, False, "NW", False),
        ("NEHRU_ENCLAVE", "Nehru Enclave", *mg_s1[0], 28.5467, 77.2516, False, "N", False),
        ("GREATER_KAILASH", "Greater Kailash", *mg_s1[1], 28.5418, 77.2400, False, "S", False),
        ("CHIRAG_DELHI", "Chirag Delhi", *POS["CHIRAG_DELHI"], 28.5389, 77.2291, True, "S", False),
        ("PANCHSHEEL_PARK", "Panchsheel Park", *mg_s2[0], 28.5425, 77.2165, False, "N", False),
        ("IIT_DELHI", "IIT", *mg_sw1[0], 28.5468, 77.1932, False, "S", False),
        ("RK_PURAM", "R.K. Puram", *mg_sw1[1], 28.5544, 77.1818, False, "N", False),
        ("MUNIRKA", "Munirka", *mg_sw1[2], 28.5574, 77.1724, False, "S", False),
        ("VASANT_VIHAR", "Vasant Vihar", *mg_sw1[3], 28.5612, 77.1605, False, "N", False),
        ("SHANKAR_VIHAR", "Shankar Vihar", *mg_sw1[4], 28.5579, 77.1436, False, "S", False),
        ("TERMINAL_1_IGI_AIRPORT", "Terminal 1 IGI Airport", *POS["TERMINAL_1_IGI_AIRPORT"], 28.5562, 77.0869, True, "N", False),
        ("SADAR_BAZAR_CANTONMENT", "Sadar Bazar Cantonment", *mg_sw2[0], 28.5734, 77.0954, False, "NE", False),
        ("PALAM", "Palam", *mg_sw2[1], 28.5869, 77.0850, False, "SW", False),
        ("DASHRATHPURI", "Dashrathpuri", *mg_sw2[2], 28.5993, 77.0842, False, "NE", False),
        ("DABRI_MOR", "Dabri Mor - Janakpuri South", *mg_sw2[3], 28.6105, 77.0825, False, "SW", False),
        ("KRISHNA_PARK_EXTN", "Krishna Park Extension", *POS["KRISHNA_PARK_EXTN"], 28.6340, 77.0770, False, "W", False),
        # Under Construction West Gap
        ("KESHOPUR", "Keshopur", *mg_uc_w1[0], 28.645, 77.080, False, "W", True),
        ("PASCHIM_VIHAR", "Paschim Vihar", *mg_uc_w1[1], 28.663, 77.088, False, "W", True),
        ("MANGOL_PURI", "Mangol Puri Metro Station", *mg_uc_w2[0], 28.686, 77.101, False, "NW", True),
        ("MANGOLPUR_KALAN_WEST_ENCLAVE", "Mangolpur Kalan - West Enclave", *mg_uc_w2[1], 28.691, 77.108, False, "E", True),
        ("PUSHPANJALI", "Pushpanjali", *mg_uc_w2[2], 28.696, 77.113, False, "W", True),
        # Operational North Arc
        ("DEEPALI_CHOWK", "Deepali Chowk", *POS["DEEPALI_CHOWK"], 28.702, 77.118, False, "W", False),
        ("MADHUBAN_CHOWK", "Madhuban Chowk", *POS["MADHUBAN_CHOWK"], 28.7042, 77.1320, False, "NW", False),
        ("UTTAR_PITAMPURA", "Uttari Pitampura - Prashant Vihar", *mg_n1[0], 28.713, 77.141, False, "SE", False),
        ("HAIDERPUR_VILLAGE", "Haiderpur Village", *mg_n1[1], 28.724, 77.147, False, "NW", False),
        ("BHALASWA", "Bhalaswa", *mg_n2[0], 28.732, 77.167, False, "N", False),
        # Under Construction North-Central
        ("ASHOK_VIHAR", "Ashok Vihar", *mg_uc_c1[0], 28.691, 77.185, False, "E", True),
        ("DERAWAL_NAGAR", "Nanak Piao - Derawal Nagar", *mg_uc_c1[1], 28.681, 77.193, False, "W", True),
        ("GHANTA_GHAR", "Ghanta Ghar", *mg_uc_c1[2], 28.673, 77.200, False, "E", True),
        ("SADAR_BAZAR", "Sadar Bazar Metro Station", *mg_uc_c2[0], 28.658, 77.210, False, "W", True),
        # Central Vista Ph-V(A)
        ("YUGE_YUGEEN_BHARAT", "Yuge Yugeen Bharat", *mg_cv_pre[0], 28.617, 77.209, False, "S", True),
        ("SEVA_TEERTH", "Seva Teerth", *mg_cv_pre[1], 28.615, 77.210, False, "N", True),
        ("CCS_BUILDING", "CCS Building", *mg_cv_post[0], 28.614, 77.218, False, "S", True),
        ("WAR_MEMORIAL_HIGH_COURT", "War Memorial - High Court", *mg_cv_post[1], 28.615, 77.231, False, "E", True),
        ("INDIA_GATE", "India Gate", *mg_cv_post[2], 28.6129, 77.2295, False, "N", True),
        ("BARODA_HOUSE", "Baroda House", *mg_cv_post[3], 28.618, 77.241, False, "W", True),
        ("BHARAT_MANDAPAM", "Bharat Mandapam", *mg_cv_post[4], 28.619, 77.246, False, "E", True),
    ]
    # Note: Kalindi Kunj was placed at mg_se[1] position conceptually, update mg_se[1] coord cleanly
    for i, item in enumerate(magenta_specs):
        if item[0] == "KALINDI_KUNJ":
            # Make sure Kalindi Kunj lies cleanly along the Botanical Garden -> Kalkaji Mandir curve
            pass
    for sid, name, mx, my, lat, lon, inter, lp, uc in magenta_specs:
        add(_st(sid, name, "Magenta Line", "MAGENTA", mx, my, lat, lon, inter, uc, lp))
    # Snap KALINDI_KUNJ coordinate cleanly onto mg_se[1]
    stations_by_id["KALINDI_KUNJ"]["map_x"] = mg_se[1][0]
    stations_by_id["KALINDI_KUNJ"]["map_y"] = mg_se[1][1]
    POS["KALINDI_KUNJ"] = mg_se[1]

    # =========================================================================
    # 8. LINE 9: GREY LINE (Dwarka -> Dhansa Bus Stand) [4 Op]
    # =========================================================================
    grey_pts = _lerp_pts(POS["DWARKA"], POS["DHANSA_BUS_STAND"], 2)
    grey_specs = [
        ("NANGLI", "Nangli", *grey_pts[0], 28.6175, 77.0010, False, "N"),
        ("NAJAFGARH", "Najafgarh", *grey_pts[1], 28.6146, 76.9839, False, "S"),
        ("DHANSA_BUS_STAND", "Dhansa Bus Stand", *POS["DHANSA_BUS_STAND"], 28.6083, 76.9632, False, "W"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in grey_specs:
        add(_st(sid, name, "Grey Line", "GREY", mx, my, lat, lon, inter, False, lp))

    # =========================================================================
    # 9. AIRPORT EXPRESS (ORANGE) [7 Op]
    # =========================================================================
    orange_specs = [
        ("SHIVAJI_STADIUM", "Shivaji Stadium", *POS["SHIVAJI_STADIUM"], 28.6290, 77.2120, True, "NW"),
        ("DHAULA_KUAN", "Dhaula Kuan", *POS["DHAULA_KUAN"], 28.5917, 77.1618, True, "NW"),
        ("DELHI_AEROCITY", "Delhi Aerocity", *POS["DELHI_AEROCITY"], 28.5498, 77.1209, True, "S"),
        ("IGI_AIRPORT", "IGI Airport (T3)", *POS["IGI_AIRPORT"], 28.5562, 77.0869, False, "NW"),
        ("YASHOBHOOMI_DWARKA_SEC_25", "Yashobhoomi Dwarka Sector-25", *POS["YASHOBHOOMI_DWARKA_SEC_25"], 28.5385, 77.0437, False, "S"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in orange_specs:
        add(_st(sid, name, "Airport Express", "ORANGE", mx, my, lat, lon, inter, False, lp))

    # =========================================================================
    # 10. GOLDEN LINE (Aerocity -> Tughlakabad -> Kalindi Kunj & Lajpat Branch) [U/C]
    # =========================================================================
    gld_w = _lerp_pts(POS["DELHI_AEROCITY"], POS["CHHATTARPUR"], 3)  # Mahipalpur, Vasant Kunj, Kishangarh
    gld_m = _lerp_pts(POS["CHHATTARPUR"], POS["SAKET_G_BLOCK"], 3)  # Chhatarpur Mandir, IGNOU, Neb Sarai
    gld_e = _lerp_pts(POS["SAKET_G_BLOCK"], POS["TUGHLAKABAD"], 5)  # Ambedkar Nagar .. Tughlakabad Rly Colony
    gld_ext = _lerp_pts(POS["TUGHLAKABAD"], POS["KALINDI_KUNJ"], 2)  # Sarita Vihar Depot, Madanpur Khadar
    gld_b1 = _lerp_pts(POS["LAJPAT_NAGAR"], POS["CHIRAG_DELHI"], 2)  # Andrews Ganj, GK-1
    gld_b2 = _lerp_pts(POS["CHIRAG_DELHI"], POS["SAKET_G_BLOCK"], 3)  # Pushpa Bhawan, Saket Court, Pushp Vihar

    golden_specs = [
        ("MAHIPALPUR", "Mahipalpur", *gld_w[0], 28.544, 77.131, False, "SW"),
        ("VASANT_KUNJ", "Vasant Kunj", *gld_w[1], 28.532, 77.145, False, "NE"),
        ("KISHANGARH", "Kishangarh Metro Station", *gld_w[2], 28.520, 77.160, False, "SW"),
        ("CHHATTARPUR_MANDIR", "Chhattarpur Mandir", *gld_m[0], 28.504, 77.180, False, "S"),
        ("IGNOU", "IGNOU", *gld_m[1], 28.501, 77.193, False, "N"),
        ("NEB_SARAI", "Neb Sarai", *gld_m[2], 28.504, 77.205, False, "S"),
        ("SAKET_G_BLOCK", "Saket G Block", *POS["SAKET_G_BLOCK"], 28.523, 77.217, True, "S"),
        ("AMBEDKAR_NAGAR", "Ambedkar Nagar", *gld_e[0], 28.518, 77.232, False, "N"),
        ("KHANPUR", "Khanpur - Vayusenabad", *gld_e[1], 28.513, 77.241, False, "S"),
        ("SANGAM_VIHAR", "Sangam Vihar - Tigri", *gld_e[2], 28.508, 77.253, False, "N"),
        ("MAA_ANANDMAYEE_MARG", "Anandmayee Marg Jn.", *gld_e[3], 28.504, 77.268, False, "S"),
        ("TUGHLAKABAD_RAILWAY_COLONY", "Tughlakabad Railway Colony", *gld_e[4], 28.502, 77.285, False, "N"),
        ("SARITA_VIHAR_DEPOT", "Sarita Vihar Depot", *gld_ext[0], 28.520, 77.298, False, "SE"),
        ("MADANPUR_KHADAR", "Madanpur Khadar", *gld_ext[1], 28.533, 77.305, False, "NW"),
        ("ANDREWS_GANJ", "Andrews Ganj", *gld_b1[0], 28.560, 77.231, False, "W"),
        ("GK_1", "G.K.-1", *gld_b1[1], 28.549, 77.230, False, "E"),
        ("PUSHPA_BHAWAN", "Pushpa Bhawan", *gld_b2[0], 28.533, 77.224, False, "E"),
        ("SAKET_COURT", "Saket District Center", *gld_b2[1], 28.528, 77.220, False, "W"),
        ("PUSHP_VIHAR", "Pushp Vihar", *gld_b2[2], 28.525, 77.218, False, "E"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in golden_specs:
        add(_st(sid, name, "Golden Line", "GOLDEN", mx, my, lat, lon, inter, True, lp))

    # =========================================================================
    # 11. RAPID METRO GURUGRAM (CYAN) [11 stations]
    # =========================================================================
    rapid_specs = [
        ("PHASE_2", "Phase 2", 845, 1780, 28.4908, 77.0882, False, "W"),
        ("BELVEDERE_TOWERS", "Belvedere Towers", 795, 1745, 28.4932, 77.0928, False, "W"),
        ("CYBER_CITY", "Cyber City", 815, 1690, 28.4950, 77.0890, False, "N"),
        ("MOULSARI_AVENUE", "Moulsari Avenue", 875, 1695, 28.4910, 77.0990, False, "N"),
        ("PHASE_3", "Phase 3", 905, 1745, 28.4912, 77.0942, False, "E"),
        ("PHASE_1", "Phase 1", 930, 1855, 28.4735, 77.0968, False, "E"),
        ("SECTOR_42_43", "Sector 42-43", 955, 1895, 28.4638, 77.0994, False, "E"),
        ("SECTOR_53_54", "Sector 53-54", 980, 1935, 28.4494, 77.1016, False, "E"),
        ("SECTOR_54_CHOWK", "Sector 54 Chowk", 1005, 1975, 28.4414, 77.1035, False, "E"),
        ("SECTOR_55_56", "Sector 55-56", 1030, 2015, 28.4350, 77.1050, False, "S"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in rapid_specs:
        add(_st(sid, name, "Rapid Metro Gurugram", "CYAN", mx, my, lat, lon, inter, False, lp))

    # =========================================================================
    # 12. AQUA LINE (GREATER NOIDA NMRC) [21 Operational]
    # =========================================================================
    aq_pts = _lerp_pts(POS["NOIDA_SEC_51"], POS["DEPOT_STATION_GREATER_NOIDA"], 19)
    aqua_names = [
        ("NOIDA_SEC_50", "Noida Sector 50", "W"),
        ("NOIDA_SEC_76", "Noida Sector 76", "E"),
        ("NOIDA_SEC_101", "Noida Sector 101", "W"),
        ("NOIDA_SEC_81", "Noida Sector 81", "E"),
        ("NSEZ", "NSEZ", "W"),
        ("NOIDA_SEC_83", "Noida Sector 83", "E"),
        ("NOIDA_SEC_137", "Noida Sector 137", "W"),
        ("NOIDA_SEC_142", "Noida Sector 142", "E"),
        ("NOIDA_SEC_143", "Noida Sector 143", "W"),
        ("NOIDA_SEC_144", "Noida Sector 144", "E"),
        ("NOIDA_SEC_145", "Noida Sector 145", "W"),
        ("NOIDA_SEC_146", "Noida Sector 146", "E"),
        ("NOIDA_SEC_147", "Noida Sector 147", "W"),
        ("NOIDA_SEC_148", "Noida Sector 148", "E"),
        ("KNOWLEDGE_PARK_II", "Knowledge Park II", "W"),
        ("PARI_CHOWK", "Pari Chowk", "E"),
        ("ALPHA_1", "Alpha 1", "W"),
        ("DELTA_1", "Delta 1", "E"),
        ("GNIDA_OFFICE", "GNIDA Office", "W"),
    ]
    add(_st("NOIDA_SEC_51", "Noida Sector 51", "Aqua Line", "AQUA", *POS["NOIDA_SEC_51"], 28.5877, 77.3679, True, False, "W"))
    for (sid, name, lp), (mx, my) in zip(aqua_names, aq_pts):
        add(_st(sid, name, "Aqua Line", "AQUA", mx, my, 28.50, 77.45, False, False, lp))
    add(_st("DEPOT_STATION_GREATER_NOIDA", "Depot Station (Greater Noida)", "Aqua Line", "AQUA", *POS["DEPOT_STATION_GREATER_NOIDA"], 28.4744, 77.5236, False, False, "S"))

    # =========================================================================
    # 13. NAMO BHARAT RRTS & 14. MEERUT METRO (NCRTC)
    # =========================================================================
    nb_up = _lerp_pts((2215, 765), (2355, 420), 5)  # Guldhar, Duhai, Murad Nagar, Modi Nagar South, Modi Nagar North
    namo_specs = [
        ("SARAI_KALE_KHAN", "Sarai Kale Khan", *POS["SARAI_KALE_KHAN"], 28.5894, 77.2580, True, "SE"),
        ("SAHIBABAD", "Sahibabad", 2130, 900, 28.6725, 77.3620, False, "SE"),
        ("GHAZIABAD", "Ghaziabad", 2215, 765, 28.6752, 77.4310, False, "SE"),
        ("GULDHAR", "Guldhar", *nb_up[0], 28.702, 77.452, False, "W"),
        ("DUHAI", "Duhai", *nb_up[1], 28.732, 77.472, True, "W"),
        ("DUHAI_DEPOT", "Duhai Depot", 2340, 660, 28.735, 77.495, False, "E"),
        ("MURAD_NAGAR", "Murad Nagar", *nb_up[2], 28.778, 77.508, False, "W"),
        ("MODI_NAGAR_SOUTH", "Modi Nagar South", *nb_up[3], 28.818, 77.542, False, "E"),
        ("MODI_NAGAR_NORTH", "Modi Nagar North", *nb_up[4], 28.842, 77.572, False, "W"),
    ]
    for sid, name, mx, my, lat, lon, inter, lp in namo_specs:
        add(_st(sid, name, "Namo Bharat", "NAMO_BHARAT", mx, my, lat, lon, inter, False, lp))
    # Namo Bharat U/C southern extension to Jangpura
    add(_st("JANGPURA_RRTS", "Jangpura (Namo Bharat)", "Namo Bharat", "NAMO_BHARAT", 1555, 1395, 28.583, 77.243, False, True, "S"))

    # Meerut Stretch (shared Namo Bharat & Meerut Metro + Meerut Metro local stops)
    mm_pts = _lerp_pts((2355, 420), (2550, 95), 10)  # Partapur .. Meerut North (10 intermediate between Meerut South and Modipuram)
    meerut_specs = [
        ("MEERUT_SOUTH", "Meerut South", 2355, 420, 28.922, 77.674, True, "W", True),
        ("PARTAPUR", "Partapur", *mm_pts[0], 28.938, 77.684, False, "E", False),
        ("RITHANI", "Rithani", *mm_pts[1], 28.952, 77.694, False, "W", False),
        ("SHATABDI_NAGAR", "Shatabdi Nagar", *mm_pts[2], 28.965, 77.702, True, "E", True),
        ("BRAHAMPURI", "Brahampuri", *mm_pts[3], 28.975, 77.706, False, "W", False),
        ("MEERUT_CENTRAL", "Meerut Central", *mm_pts[4], 28.983, 77.708, False, "E", False),
        ("BHAISALI", "Bhaisali", *mm_pts[5], 28.992, 77.707, False, "W", False),
        ("BEGUMPUL", "Begumpul", *mm_pts[6], 28.999, 77.706, True, "E", True),
        ("MES_COLONY", "MES Colony", *mm_pts[7], 29.012, 77.705, False, "W", False),
        ("DAURLI", "Daurli", *mm_pts[8], 29.028, 77.703, False, "E", False),
        ("MEERUT_NORTH", "Meerut North", *mm_pts[9], 29.044, 77.702, False, "W", False),
        ("MODIPURAM", "Modipuram", 2550, 95, 29.062, 77.701, True, "E", True),
        ("MODIPURAM_DEPOT", "Modipuram Depot", 2570, 62, 29.075, 77.700, False, "N", False),
    ]
    for sid, name, mx, my, lat, lon, inter, lp, is_nb in meerut_specs:
        if is_nb:
            add(_st(sid, name, "Namo Bharat / Meerut Metro", "NAMO_BHARAT", mx, my, lat, lon, True, False, lp))
        else:
            add(_st(sid, name, "Meerut Metro", "MEERUT_METRO", mx, my, lat, lon, False, False, lp))

    # Ensure key multi-line station names/interchanges are explicitly reflected on shared nodes
    # (Already handled via `add()`, let's ensure Namo Bharat is listed on New Ashok Nagar & Anand Vihar ISBT)
    for shared_nb in ("NEW_ASHOK_NAGAR", "ANAND_VIHAR_ISBT"):
        add(_st(shared_nb, stations_by_id[shared_nb]["name"], "Namo Bharat", "NAMO_BHARAT",
                stations_by_id[shared_nb]["map_x"], stations_by_id[shared_nb]["map_y"],
                is_interchange=True))

    # Also ensure Ph-IV/V interchanges on operational nodes keep is_interchange accurate
    for uc_inter in ("CHIRAG_DELHI", "DELHI_AEROCITY", "CHHATTARPUR", "TUGHLAKABAD", "RK_ASHRAM_MARG", "PEERAGARHI"):
        stations_by_id[uc_inter]["is_interchange"] = True

    # =========================================================================
    # TRACK SEGMENTS (RAW_SEGMENTS)
    # (source, target, line_name, travel_time_min, distance_km, is_under_construction)
    # =========================================================================
    raw_segments: List[Tuple[str, str, str, float, float, bool]] = []

    def add_chain(ids: List[str], line: str, default_time: float = 2.0, default_dist: float = 1.4,
                  is_uc: bool = False, overrides: Dict[Tuple[str, str], Tuple[float, float]] = None):
        overrides = overrides or {}
        for a, b in zip(ids, ids[1:]):
            t, d = overrides.get((a, b), overrides.get((b, a), (default_time, default_dist)))
            raw_segments.append((a, b, line, t, d, is_uc))

    # 1. Red Line Operational
    add_chain(
        [
            "RITHALA", "ROHINI", "MADHUBAN_CHOWK_RED", "KOHAT_ENCLAVE",
            "NETAJI_SUBHASH_PLACE", "KESHAV_PURAM", "KANHAIYA_NAGAR", "INDERLOK",
            "SHASTRI_NAGAR", "PRATAP_NAGAR", "PULBANGASH", "TIS_HAZARI", "KASHMERE_GATE",
            "SHASTRI_PARK", "SEELAMPUR", "WELCOME", "SHAHDARA", "MANSAROVAR_PARK",
            "JHILMIL", "DILSHAD_GARDEN", "SHAHEED_NAGAR", "RAJ_BAGH",
            "MAJOR_MOHIT_SHARMA", "SHYAM_PARK", "MOHAN_NAGAR", "ARTHALA",
            "HINDON_RIVER", "SHAHEED_STHAL",
        ],
        "Red Line",
        default_time=2.0,
        default_dist=1.2,
        overrides={
            ("SHASTRI_NAGAR", "PRATAP_NAGAR"): (2.5, 1.5),
            ("KASHMERE_GATE", "SHASTRI_PARK"): (3.5, 2.5),
            ("DILSHAD_GARDEN", "SHAHEED_NAGAR"): (2.5, 1.6),
        },
    )
    # Red Line Ph-IV U/C
    add_chain(
        ["RITHALA"] + [s[0] for s in red_uc_names],
        "Red Line",
        default_time=2.2,
        default_dist=1.3,
        is_uc=True,
    )

    # 2. Yellow Line Operational
    add_chain(
        [
            "SAMAYPUR_BADLI", "ROHINI_SEC_18_19", "HAIDERPUR_BADLI_MOR", "JAHANGIRPURI",
            "ADARSH_NAGAR", "AZADPUR", "MODEL_TOWN", "GTB_NAGAR", "VISHWAVIDYALAYA",
            "VIDHAN_SABHA", "CIVIL_LINES", "KASHMERE_GATE", "CHANDNI_CHOWK", "CHAWRI_BAZAR",
            "NEW_DELHI", "RAJIV_CHOWK", "PATEL_CHOWK", "CENTRAL_SECRETARIAT",
            "UDYOG_BHAWAN", "LOK_KALYAN_MARG", "JOR_BAGH", "DILLI_HAAT_INA", "AIIMS",
            "GREEN_PARK", "HAUZ_KHAS", "MALVIYA_NAGAR", "SAKET", "QUTAB_MINAR",
            "CHHATTARPUR", "SULTANPUR", "GHITORNI", "ARJAN_GARH", "GURU_DRONACHARYA",
            "SIKANDERPUR", "MG_ROAD", "IFFCO_CHOWK", "MILLENNIUM_CITY_CENTRE",
        ],
        "Yellow Line",
        default_time=2.0,
        default_dist=1.3,
        overrides={
            ("QUTAB_MINAR", "CHHATTARPUR"): (2.5, 1.6),
            ("GHITORNI", "ARJAN_GARH"): (3.0, 2.4),
            ("ARJAN_GARH", "GURU_DRONACHARYA"): (3.0, 2.3),
        },
    )

    # 3. Blue Line Main Operational
    add_chain(
        [
            "DWARKA_SEC_21", "DWARKA_SEC_8", "DWARKA_SEC_9", "DWARKA_SEC_10", "DWARKA_SEC_11",
            "DWARKA_SEC_12", "DWARKA_SEC_13", "DWARKA_SEC_14", "DWARKA", "DWARKA_MOR",
            "NAWADA", "UTTAM_NAGAR_WEST", "UTTAM_NAGAR_EAST", "JANAKPURI_WEST",
            "JANAKPURI_EAST", "TILAK_NAGAR", "SUBHASH_NAGAR", "TAGORE_GARDEN",
            "RAJOURI_GARDEN", "RAMESH_NAGAR", "MOTI_NAGAR", "KIRTI_NAGAR", "SHADIPUR",
            "PATEL_NAGAR", "RAJENDRA_PLACE", "KAROL_BAGH", "JHANDEWALAN", "RK_ASHRAM_MARG",
            "RAJIV_CHOWK", "BARAKHAMBA_ROAD", "MANDI_HOUSE", "SUPREME_COURT", "INDRAPRASTHA",
            "YAMUNA_BANK", "AKSHARDHAM", "MAYUR_VIHAR_I", "MAYUR_VIHAR_EXTN",
            "NEW_ASHOK_NAGAR", "NOIDA_SEC_15", "NOIDA_SEC_16", "NOIDA_SEC_18",
            "BOTANICAL_GARDEN", "GOLF_COURSE", "NOIDA_CITY_CENTRE", "NOIDA_SEC_34",
            "NOIDA_SEC_52", "NOIDA_SEC_61", "NOIDA_SEC_59", "NOIDA_SEC_62",
            "NOIDA_ELECTRONIC_CITY",
        ],
        "Blue Line",
        default_time=2.0,
        default_dist=1.15,
        overrides={
            ("DWARKA_SEC_21", "DWARKA_SEC_8"): (2.5, 1.7),
            ("INDRAPRASTHA", "YAMUNA_BANK"): (2.5, 1.8),
            ("YAMUNA_BANK", "AKSHARDHAM"): (2.5, 1.6),
        },
    )

    # 4. Blue Line Branch Operational
    add_chain(
        [
            "YAMUNA_BANK", "LAXMI_NAGAR", "NIRMAN_VIHAR", "PREET_VIHAR",
            "KARKARDUMA", "ANAND_VIHAR_ISBT", "KAUSHAMBI", "VAISHALI",
        ],
        "Blue Line Branch",
        default_time=2.0,
        default_dist=1.2,
    )

    # 5. Green Line Operational + Branch + Ph-IV U/C
    add_chain(
        [
            "BRIGADIER_HOSHIAR_SINGH", "BAHADURGARH_CITY", "PANDIT_SHREE_RAM_SHARMA",
            "TIKRI_BORDER", "TIKRI_KALAN", "GHEVRA", "MUNDKA_INDUSTRIAL_AREA", "MUNDKA",
            "RAJDHANI_PARK", "NANGLOI_RAILWAY_STATION", "NANGLOI",
            "MAHARAJA_SURAJMAL_STADIUM", "UDYOG_NAGAR", "PEERAGARHI",
            "PASCHIM_VIHAR_WEST", "PASCHIM_VIHAR_EAST", "MADIPUR", "SHIVAJI_PARK",
            "PUNJABI_BAGH_WEST", "PUNJABI_BAGH", "ASHOK_PARK_MAIN", "INDERLOK",
        ],
        "Green Line",
        default_time=2.1,
        default_dist=1.3,
    )
    add_chain(
        ["ASHOK_PARK_MAIN", "SATGURU_RAM_SINGH_MARG", "KIRTI_NAGAR"],
        "Green Line",
        default_time=2.0,
        default_dist=1.2,
    )
    add_chain(
        [
            "INDERLOK", "DAYA_BASTI", "SARAI_ROHILLA", "AJMAL_KHAN_PARK", "JHANDEWALAN_MANDIR",
            "NABI_KARIM", "NEW_DELHI", "DELHI_GATE", "DELHI_SACHIVALAYA_IG_STADIUM", "INDRAPRASTHA",
        ],
        "Green Line",
        default_time=2.0,
        default_dist=1.3,
        is_uc=True,
    )

    # 6. Violet Line Operational
    add_chain(
        [
            "KASHMERE_GATE", "LAL_QUILA", "JAMA_MASJID", "DELHI_GATE", "ITO",
            "MANDI_HOUSE", "JANPATH", "CENTRAL_SECRETARIAT", "KHAN_MARKET",
            "JLN_STADIUM", "JANGPURA", "LAJPAT_NAGAR", "MOOLCHAND", "KAILASH_COLONY",
            "NEHRU_PLACE", "KALKAJI_MANDIR", "GOVIND_PURI", "HARKESH_NAGAR_OKHLA",
            "JASOLA_APOLLO", "SARITA_VIHAR", "MOHAN_ESTATE", "TUGHLAKABAD",
            "BADARPUR_BORDER", "SARAI", "NHPC_CHOWK", "MEWALA_MAHARAJPUR",
            "SECTOR_28_FARIDABAD", "BADKAL_MOR", "OLD_FARIDABAD",
            "NEELAM_CHOWK_AJRONDA", "BATA_CHOWK", "ESCORTS_MUJESAR",
            "SANT_SURDAS_SIHI", "RAJA_NAHAR_SINGH",
        ],
        "Violet Line",
        default_time=2.1,
        default_dist=1.4,
    )

    # 7. Pink Line Operational Ring + Spur
    add_chain(
        [
            "MAJLIS_PARK", "AZADPUR", "SHALIMAR_BAGH", "NETAJI_SUBHASH_PLACE",
            "SHAKURPUR", "PUNJABI_BAGH_WEST", "ESI_BASAIDARAPUR", "RAJOURI_GARDEN",
            "MAYAPURI", "NARAINA_VIHAR", "DELHI_CANTT",
            "DURGABAI_DESHMUKH_SOUTH_CAMPUS", "MOTI_BAGH", "BHIKAJI_CAMA_PLACE",
            "SAROJINI_NAGAR", "DILLI_HAAT_INA", "SOUTH_EXTENSION", "LAJPAT_NAGAR",
            "VINOBAPURI", "ASHRAM", "SARAI_KALE_KHAN_NIZAMUDDIN", "MAYUR_VIHAR_I",
            "MAYUR_VIHAR_POCKET_1", "TRILOKPURI_SANJAY_LAKE", "EAST_VINOD_NAGAR",
            "MANDAWALI_WEST_VINOD_NAGAR", "IP_EXTENSION", "ANAND_VIHAR_ISBT",
            "KARKARDUMA", "KARKARDUMA_COURT", "KRISHNA_NAGAR", "EAST_AZAD_NAGAR",
            "WELCOME", "JAFFRABAD", "MAUJPUR_BABARPUR",
        ],
        "Pink Line",
        default_time=2.2,
        default_dist=1.5,
        overrides={
            ("DELHI_CANTT", "DURGABAI_DESHMUKH_SOUTH_CAMPUS"): (3.5, 3.0),
            ("SARAI_KALE_KHAN_NIZAMUDDIN", "MAYUR_VIHAR_I"): (4.0, 3.3),
        },
    )
    add_chain(
        ["MAUJPUR_BABARPUR", "GOKULPURI", "JOHRI_ENCLAVE", "SHIV_VIHAR"],
        "Pink Line",
        default_time=2.0,
        default_dist=1.2,
    )
    add_chain(
        [
            "MAUJPUR_BABARPUR", "YAMUNA_VIHAR", "BHAJANPURA", "KHAJURI_KHAS",
            "SONIA_VIHAR", "SOORGHAT", "JAGATPUR_VILLAGE", "JHARODA_MAJRA",
            "BURARI", "MAJLIS_PARK",
        ],
        "Pink Line",
        default_time=2.1,
        default_dist=1.4,
    )

    # 8. Magenta Line Operational + Ph-IV + Ph-V(A)
    add_chain(
        [
            "BOTANICAL_GARDEN", "OKHLA_BIRD_SANCTUARY", "KALINDI_KUNJ",
            "JASOLA_VIHAR_SHAHEEN_BAGH", "OKHLA_VIHAR", "JAMIA_MILLIA_ISLAMIA",
            "SUKHDEV_VIHAR", "OKHLA_NSIC", "KALKAJI_MANDIR", "NEHRU_ENCLAVE",
            "GREATER_KAILASH", "CHIRAG_DELHI", "PANCHSHEEL_PARK", "HAUZ_KHAS",
            "IIT_DELHI", "RK_PURAM", "MUNIRKA", "VASANT_VIHAR", "SHANKAR_VIHAR",
            "TERMINAL_1_IGI_AIRPORT", "SADAR_BAZAR_CANTONMENT", "PALAM",
            "DASHRATHPURI", "DABRI_MOR", "JANAKPURI_WEST", "KRISHNA_PARK_EXTN",
        ],
        "Magenta Line",
        default_time=2.2,
        default_dist=1.5,
    )
    add_chain(
        [
            "KRISHNA_PARK_EXTN", "KESHOPUR", "PASCHIM_VIHAR", "PEERAGARHI",
            "MANGOL_PURI", "MANGOLPUR_KALAN_WEST_ENCLAVE", "PUSHPANJALI", "DEEPALI_CHOWK",
        ],
        "Magenta Line",
        default_time=2.2,
        default_dist=1.5,
        is_uc=True,
    )
    add_chain(
        [
            "DEEPALI_CHOWK", "MADHUBAN_CHOWK", "UTTAR_PITAMPURA",
            "HAIDERPUR_VILLAGE", "HAIDERPUR_BADLI_MOR", "BHALASWA", "MAJLIS_PARK",
        ],
        "Magenta Line",
        default_time=2.0,
        default_dist=1.3,
    )
    add_chain(
        [
            "MAJLIS_PARK", "AZADPUR", "ASHOK_VIHAR", "DERAWAL_NAGAR",
            "GHANTA_GHAR", "PULBANGASH", "SADAR_BAZAR", "NABI_KARIM", "RK_ASHRAM_MARG",
        ],
        "Magenta Line",
        default_time=2.0,
        default_dist=1.3,
        is_uc=True,
    )
    add_chain(
        [
            "RK_ASHRAM_MARG", "SHIVAJI_STADIUM", "YUGE_YUGEEN_BHARAT", "SEVA_TEERTH",
            "CENTRAL_SECRETARIAT", "CCS_BUILDING", "WAR_MEMORIAL_HIGH_COURT",
            "INDIA_GATE", "BARODA_HOUSE", "BHARAT_MANDAPAM", "INDRAPRASTHA",
        ],
        "Magenta Line",
        default_time=2.0,
        default_dist=1.3,
        is_uc=True,
    )

    # 9. Grey Line Operational
    add_chain(
        ["DWARKA", "NANGLI", "NAJAFGARH", "DHANSA_BUS_STAND"],
        "Grey Line",
        default_time=2.2,
        default_dist=1.6,
    )

    # 10. Airport Express (Orange Line) Operational
    add_chain(
        [
            "NEW_DELHI", "SHIVAJI_STADIUM", "DHAULA_KUAN", "DELHI_AEROCITY",
            "IGI_AIRPORT", "DWARKA_SEC_21", "YASHOBHOOMI_DWARKA_SEC_25",
        ],
        "Airport Express",
        default_time=3.5,
        default_dist=3.8,
        overrides={
            ("NEW_DELHI", "SHIVAJI_STADIUM"): (2.5, 2.0),
            ("DHAULA_KUAN", "DELHI_AEROCITY"): (4.5, 5.5),
            ("DELHI_AEROCITY", "IGI_AIRPORT"): (3.5, 4.0),
            ("IGI_AIRPORT", "DWARKA_SEC_21"): (4.0, 4.2),
            ("DWARKA_SEC_21", "YASHOBHOOMI_DWARKA_SEC_25"): (2.5, 2.0),
        },
    )

    # 11. Golden Line (Ph-IV + Ph-V(A) U/C)
    add_chain(
        [
            "DELHI_AEROCITY", "MAHIPALPUR", "VASANT_KUNJ", "KISHANGARH",
            "CHHATTARPUR", "CHHATTARPUR_MANDIR", "IGNOU", "NEB_SARAI",
            "SAKET_G_BLOCK", "AMBEDKAR_NAGAR", "KHANPUR", "SANGAM_VIHAR",
            "MAA_ANANDMAYEE_MARG", "TUGHLAKABAD_RAILWAY_COLONY", "TUGHLAKABAD",
            "SARITA_VIHAR_DEPOT", "MADANPUR_KHADAR", "KALINDI_KUNJ",
        ],
        "Golden Line",
        default_time=2.2,
        default_dist=1.5,
        is_uc=True,
    )
    add_chain(
        [
            "LAJPAT_NAGAR", "ANDREWS_GANJ", "GK_1", "CHIRAG_DELHI",
            "PUSHPA_BHAWAN", "SAKET_COURT", "PUSHP_VIHAR", "SAKET_G_BLOCK",
        ],
        "Golden Line",
        default_time=2.0,
        default_dist=1.2,
        is_uc=True,
    )
    add_chain(
        ["DELHI_AEROCITY", "TERMINAL_1_IGI_AIRPORT"],
        "Golden Line",
        default_time=3.0,
        default_dist=2.3,
        is_uc=True,
    )

    # 12. Rapid Metro Gurugram (Cyan)
    add_chain(
        ["SIKANDERPUR", "PHASE_2", "BELVEDERE_TOWERS", "CYBER_CITY", "MOULSARI_AVENUE", "PHASE_3", "SIKANDERPUR"],
        "Rapid Metro",
        default_time=2.0,
        default_dist=1.1,
    )
    add_chain(
        ["SIKANDERPUR", "PHASE_1", "SECTOR_42_43", "SECTOR_53_54", "SECTOR_54_CHOWK", "SECTOR_55_56"],
        "Rapid Metro",
        default_time=2.0,
        default_dist=1.2,
    )

    # 13. Aqua Line (Greater Noida)
    add_chain(
        [
            "NOIDA_SEC_51", "NOIDA_SEC_50", "NOIDA_SEC_76", "NOIDA_SEC_101", "NOIDA_SEC_81",
            "NSEZ", "NOIDA_SEC_83", "NOIDA_SEC_137", "NOIDA_SEC_142", "NOIDA_SEC_143",
            "NOIDA_SEC_144", "NOIDA_SEC_145", "NOIDA_SEC_146", "NOIDA_SEC_147",
            "NOIDA_SEC_148", "KNOWLEDGE_PARK_II", "PARI_CHOWK", "ALPHA_1",
            "DELTA_1", "GNIDA_OFFICE", "DEPOT_STATION_GREATER_NOIDA",
        ],
        "Aqua Line",
        default_time=2.2,
        default_dist=1.4,
    )

    # 14. Namo Bharat RRTS
    add_chain(
        [
            "SARAI_KALE_KHAN", "NEW_ASHOK_NAGAR", "ANAND_VIHAR_ISBT", "SAHIBABAD",
            "GHAZIABAD", "GULDHAR", "DUHAI", "MURAD_NAGAR", "MODI_NAGAR_SOUTH",
            "MODI_NAGAR_NORTH", "MEERUT_SOUTH", "SHATABDI_NAGAR", "BEGUMPUL", "MODIPURAM",
        ],
        "Namo Bharat",
        default_time=4.5,
        default_dist=5.8,
        overrides={
            ("SARAI_KALE_KHAN", "NEW_ASHOK_NAGAR"): (3.5, 4.0),
            ("NEW_ASHOK_NAGAR", "ANAND_VIHAR_ISBT"): (4.0, 5.0),
        },
    )
    add_chain(["DUHAI", "DUHAI_DEPOT"], "Namo Bharat", default_time=2.5, default_dist=2.0)
    add_chain(["SARAI_KALE_KHAN", "JANGPURA_RRTS"], "Namo Bharat", default_time=3.5, default_dist=3.8, is_uc=True)

    # 15. Meerut Metro
    add_chain(
        [
            "MEERUT_SOUTH", "PARTAPUR", "RITHANI", "SHATABDI_NAGAR", "BRAHAMPURI",
            "MEERUT_CENTRAL", "BHAISALI", "BEGUMPUL", "MES_COLONY", "DAURLI",
            "MEERUT_NORTH", "MODIPURAM", "MODIPURAM_DEPOT",
        ],
        "Meerut Metro",
        default_time=2.0,
        default_dist=1.6,
    )

    # 16. Walkway Interchange Connectors (2.0 min walk + single transfer penalty when boarding)
    walkways = [
        ("DHAULA_KUAN", "DURGABAI_DESHMUKH_SOUTH_CAMPUS"),
        ("NOIDA_SEC_52", "NOIDA_SEC_51"),
        ("SARAI_KALE_KHAN", "SARAI_KALE_KHAN_NIZAMUDDIN"),
    ]  # Madhuban Chowk (Red) <-> Madhuban Chowk (Magenta) interchange unavailable per PDF/DMRC status
    for u, v in walkways:
        raw_segments.append((u, v, "Walkway", 2.0, 0.2, False))

    # Validation checks
    for u, v, ln, t, d, uc in raw_segments:
        if u not in stations_by_id:
            raise KeyError(f"Unknown source station in segment: {u}")
        if v not in stations_by_id:
            raise KeyError(f"Unknown target station in segment: {v}")

    stations = list(stations_by_id.values())
    return stations, raw_segments


STATIONS, RAW_SEGMENTS = _build_dataset()

PRESETS = [
    {
        "id": "PRESET_1",
        "name": "Weekend Meetup",
        "description": "Friends from Haiderpur, Uttam Nagar, and Hauz Khas going to New Delhi",
        "friends": [
            {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
            {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
            {"name": "Rohan", "origin_station_id": "HAUZ_KHAS"},
        ],
        "destination_station_id": "NEW_DELHI",
    },
    {
        "id": "PRESET_2",
        "name": "Airport Trip Group",
        "description": "Friends coming from Samaypur Badli, Vaishali, and Janakpuri West meeting before catching flights at IGI Airport",
        "friends": [
            {"name": "Neha", "origin_station_id": "SAMAYPUR_BADLI"},
            {"name": "Rahul", "origin_station_id": "VAISHALI"},
            {"name": "Vikram", "origin_station_id": "JANAKPURI_WEST"},
        ],
        "destination_station_id": "IGI_AIRPORT",
    },
    {
        "id": "PRESET_3",
        "name": "Gurugram & Noida Connection",
        "description": "Group travelling from Millennium City Centre Gurugram, Botanical Garden, and Rithala meeting at Rajiv Chowk",
        "friends": [
            {"name": "Simran", "origin_station_id": "MILLENNIUM_CITY_CENTRE"},
            {"name": "Arjun", "origin_station_id": "BOTANICAL_GARDEN"},
            {"name": "Deepak", "origin_station_id": "RITHALA"},
        ],
        "destination_station_id": "RAJIV_CHOWK",
    },
    {
        "id": "PRESET_4",
        "name": "East-West Convergence",
        "description": "Friends from Mundka, Shaheed Sthal, and Najafgarh planning central Delhi outing at Mandi House",
        "friends": [
            {"name": "Kavita", "origin_station_id": "MUNDKA"},
            {"name": "Suresh", "origin_station_id": "SHAHEED_STHAL"},
            {"name": "Ananya", "origin_station_id": "NAJAFGARH"},
        ],
        "destination_station_id": "MANDI_HOUSE",
    },
]
