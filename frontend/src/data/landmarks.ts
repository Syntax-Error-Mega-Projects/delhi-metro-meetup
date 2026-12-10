export interface LandmarkEntry {
  stationId: string;
  label: string;
  keywords: string[];
}

export const DELHI_NCR_LANDMARKS: LandmarkEntry[] = [
  { stationId: 'RAJIV_CHOWK', label: 'Connaught Place (CP)', keywords: ['cp', 'connaught place', 'palika bazaar', 'inner circle', 'outer circle'] },
  { stationId: 'JANPATH', label: 'Janpath & Agrasen Ki Baoli', keywords: ['janpath market', 'agrasen ki baoli', 'imperial hotel'] },
  { stationId: 'PATEL_CHOWK', label: 'Jantar Mantar & Central Vista', keywords: ['jantar mantar', 'bangla sahib', 'india gate', 'parliament', 'kartavya path'] },
  { stationId: 'VISHWAVIDYALAYA', label: 'DU North Campus & Kamla Nagar', keywords: ['du', 'delhi university', 'north campus', 'hudson lane', 'kamla nagar', 'hindu college', 'stephens', 'miranda'] },
  { stationId: 'VIDHAN_SABHA', label: 'Majnu Ka Tilla (MKT)', keywords: ['majnu ka tilla', 'mkt', 'tibetan market', 'signature bridge'] },
  { stationId: 'DURGABAI_DESHMUKH_SOUTH_CAMPUS', label: 'DU South Campus', keywords: ['south campus', 'venky', 'sriv', 'moti bagh', 'benito juarez'] },
  { stationId: 'HAUZ_KHAS', label: 'Hauz Khas Village & Deer Park', keywords: ['hkv', 'hauz khas village', 'deer park', 'sda', 'green park cafes'] },
  { stationId: 'IIT_DELHI', label: 'IIT Delhi Campus', keywords: ['iit', 'iit delhi', 'sda market', 'ber sarai'] },
  { stationId: 'MUNIRKA', label: 'JNU & Munirka Market', keywords: ['jnu', 'jawaharlal nehru university', 'munirka', 'vasant kunj'] },
  { stationId: 'MALVIYA_NAGAR', label: 'Select Citywalk & DLF Avenue (Saket)', keywords: ['select citywalk', 'dlf avenue', 'saket malls', 'khirki', 'max hospital saket'] },
  { stationId: 'SAKET', label: 'Saket & Garden of Five Senses', keywords: ['garden of five senses', 'saidulajab', 'champa gali'] },
  { stationId: 'QUTAB_MINAR', label: 'Qutub Minar & Mehrauli Cafes', keywords: ['qutub minar', 'mehrauli', 'ambawatta', 'olive bar'] },
  { stationId: 'KHAN_MARKET', label: 'Khan Market & India Gate East', keywords: ['khan market', 'lutyens', 'india gate', 'lodhi road', 'pandara road'] },
  { stationId: 'JOR_BAGH', label: 'Lodhi Garden & Safdarjung Tomb', keywords: ['lodhi garden', 'lodhi art district', 'safdarjung tomb', 'khanna market'] },
  { stationId: 'DILLI_HAAT_INA', label: 'Dilli Haat (INA)', keywords: ['dilli haat', 'ina market', 'safdarjung hospital'] },
  { stationId: 'SAROJINI_NAGAR', label: 'Sarojini Nagar Market', keywords: ['sarojini', 'sn market', 'sarojini market', 'street shopping'] },
  { stationId: 'LAJPAT_NAGAR', label: 'Lajpat Nagar Central Market', keywords: ['central market', 'lajpat market', 'amar colony'] },
  { stationId: 'KALKAJI_MANDIR', label: 'Lotus Temple & Kalkaji', keywords: ['lotus temple', 'bahai temple', 'kalkaji temple', 'nsic', 'nehru enclave'] },
  { stationId: 'NEHRU_PLACE', label: 'Nehru Place IT Market & Epicuria', keywords: ['epicuria', 'nehru place', 'it market', 'pc market'] },
  { stationId: 'AIIMS', label: 'AIIMS & Safdarjung Medical Hub', keywords: ['aiims', 'safdarjung', 'ansari nagar'] },
  { stationId: 'LAL_QUILA', label: 'Red Fort (Lal Quila)', keywords: ['red fort', 'lal qila', 'sunehri masjid'] },
  { stationId: 'CHANDNI_CHOWK', label: 'Chandni Chowk & Paranthe Wali Gali', keywords: ['paranthe wali gali', 'old delhi food', 'sis ganj', 'town hall', 'fountain'] },
  { stationId: 'JAMA_MASJID', label: 'Jama Masjid & Karim Hotel', keywords: ['jama masjid', 'karims', 'matia mahal', 'old delhi'] },
  { stationId: 'NEW_DELHI', label: 'New Delhi Railway Station (NDLS)', keywords: ['ndls', 'new delhi railway', 'paharganj', 'ajmeri gate'] },
  { stationId: 'ANAND_VIHAR_ISBT', label: 'Anand Vihar Terminal & EDM Mall', keywords: ['anand vihar railway', 'isbt', 'edm mall', 'kaushambi', 'rrts'] },
  { stationId: 'SARAI_KALE_KHAN_NIZAMUDDIN', label: 'Hazrat Nizamuddin Railway Station', keywords: ['nizamuddin railway', 'hzm', 'humayun tomb link', 'isbt sarai kale khan'] },
  { stationId: 'KASHMERE_GATE', label: 'Kashmere Gate ISBT', keywords: ['isbt kashmere gate', 'mori gate', 'st james church'] },
  { stationId: 'SUPREME_COURT', label: 'Pragati Maidan (Bharat Mandapam) & Zoo', keywords: ['pragati maidan', 'bharat mandapam', 'delhi zoo', 'sunder nursery', 'purana qila', 'itpo'] },
  { stationId: 'MANDI_HOUSE', label: 'Mandi House Cultural Zone & Triveni', keywords: ['nsd', 'triveni', 'kamani', 'bengali market', 'sriram centre'] },
  { stationId: 'AKSHARDHAM', label: 'Swaminarayan Akshardham Temple', keywords: ['akshardham', 'commonwealth village'] },
  { stationId: 'NOIDA_SEC_18', label: 'DLF Mall of India & GIP (Noida Sec 18)', keywords: ['dlf mall of india', 'gip', 'great india place', 'atta market', 'worlds of wonder'] },
  { stationId: 'BOTANICAL_GARDEN', label: 'Okhla Bird Sanctuary Link', keywords: ['okhla bird sanctuary', 'amity noida'] },
  { stationId: 'CYBER_CITY', label: 'DLF CyberHub & Cyber City', keywords: ['cyberhub', 'cyber hub', 'dlf cyber city', 'ambience mall link'] },
  { stationId: 'MILLENNIUM_CITY_CENTRE', label: 'HUDA City Centre & Galleria (Gurugram)', keywords: ['huda city centre', 'leisure valley', 'kingdom of dreams', 'galleria market'] },
  { stationId: 'DELHI_AEROCITY', label: 'Worldmark Aerocity', keywords: ['aerocity', 'worldmark', 'jw marriott', 'mahipalpur'] },
  { stationId: 'IGI_AIRPORT', label: 'Delhi Airport Terminal 3 (T3)', keywords: ['t3', 'terminal 3', 'international airport', 'igi t3'] },
  { stationId: 'TERMINAL_1_IGI_AIRPORT', label: 'Delhi Airport Terminal 1 (T1)', keywords: ['t1', 'terminal 1', 'domestic airport', 'igi t1'] },
  { stationId: 'RAJOURI_GARDEN', label: 'Pacific Mall & TDI Mall (Rajouri)', keywords: ['tdi mall', 'city square', 'west gate mall', 'bk market'] },
  { stationId: 'SUBHASH_NAGAR', label: 'Pacific Mall Tagore Garden', keywords: ['pacific mall', 'tagore garden mall'] },
  { stationId: 'KAROL_BAGH', label: 'Gaffar Market & Ajmal Khan Road', keywords: ['gaffar market', 'ajmal khan', 'upsc coaching', 'orn'] },
  { stationId: 'RAJENDRA_PLACE', label: 'Old Rajinder Nagar (ORN) & BLK', keywords: ['orn', 'old rajinder nagar', 'blk hospital', 'pusa road'] },
  { stationId: 'DWARKA_MOR', label: 'NSUT Dwarka Sector 3 Link', keywords: ['nsut', 'nsit', 'kakrola'] },
  { stationId: 'SAMAYPUR_BADLI', label: 'DTU Rohini Link', keywords: ['dtu', 'dce', 'shahbad daulatpur'] },
  { stationId: 'MAYUR_VIHAR_EXTN', label: 'Shree Ram Mandir Mayur Vihar', keywords: ['shree ram mandir mayur vihar', 'ram mandir mayur vihar'] },
  { stationId: 'BHARAT_MANDAPAM', label: 'Bharat Mandapam & ITPO (Ph-V)', keywords: ['itpo', 'pragati maidan'] },
  { stationId: 'MADHUBAN_CHOWK_RED', label: 'Pitampura (Red Line) & Madhuban Chowk', keywords: ['pitampura', 'madhuban chowk red'] },
  { stationId: 'ROHINI', label: 'Dr. Baba Saheb Ambedkar Hospital & Unity One', keywords: ['rohini east', 'rohini west', 'dr baba saheb ambedkar hospital', 'bsa hospital', 'unity one', 'crowne plaza rohini'] },
  { stationId: 'RITHALA', label: 'Adventure Island & Metro Walk Mall', keywords: ['adventure island', 'metro walk', 'rohini sector 10'] },
  { stationId: 'PARI_CHOWK', label: 'Greater Noida & Grand Venice Mall', keywords: ['grand venice', 'sharda', 'galgotias', 'knowledge park'] },
];

const LANDMARK_BY_STATION = new Map<string, LandmarkEntry[]>();
for (const entry of DELHI_NCR_LANDMARKS) {
  const list = LANDMARK_BY_STATION.get(entry.stationId) || [];
  list.push(entry);
  LANDMARK_BY_STATION.set(entry.stationId, list);
}

/**
 * Returns matched landmark label when a query matches any nearby landmark keyword for a station.
 */
export function matchLandmarkForStation(stationId: string, query: string): string | null {
  const term = query.trim().toLowerCase();
  if (!term) return null;
  const entries = LANDMARK_BY_STATION.get(stationId);
  if (!entries) return null;
  for (const e of entries) {
    if (
      e.label.toLowerCase().includes(term) ||
      e.keywords.some((kw) => kw.includes(term) || term.includes(kw))
    ) {
      return e.label;
    }
  }
  return null;
}
