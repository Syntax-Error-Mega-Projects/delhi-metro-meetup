import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Station,
  TrackSegment,
  ProgressivePlan,
  FriendInput,
  MapClickMode,
  UserProfile,
  SearchHistoryItem,
  SavedMemberItem,
  AuthResponse,
  MeetupRoomState,
  TimeSchedulingMode,
} from './types';
import * as api from './services/api';
import { FriendInputList, MemberDraft } from './components/FriendInputList';
import { DestinationSelect } from './components/DestinationSelect';
import { DestinationSuggestPanel } from './components/DestinationSuggestPanel';
import { ProgressivePlanPanel } from './components/ProgressivePlanPanel';
import { LiveRoomModal } from './components/LiveRoomModal';
import { MetroMap } from './components/MetroMap';
import { AuthModal } from './components/AuthModal';
import { ProfileModal } from './components/ProfileModal';
import { WebLandingPage } from './components/WebLandingPage';
import { getFriendColor } from './constants/lines';
import {
  computeEffectiveStartTime,
  getDefaultStartTime,
  getDefaultTargetArrivalTime,
} from './utils/time';
import { decodeSharedUrlParams, isRunningInNativeOrStandaloneApp } from './utils/sharePlan';
import { findNearestStation, haversineDistanceKm } from './utils/nearestStation';
import {
  computeMemberLiveTelemetry,
  estimateApproachMinutes,
} from './utils/liveLocationEngine';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Flag,
  Loader2,
  LogIn,
  Map as MapIcon,
  MapPin,
  Moon,
  Radio,
  Route,
  Share,
  SlidersHorizontal,
  Sun,
  Undo2,
  Users,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type MobileSheetTab = 'members' | 'destination' | 'plan';

function App() {
  const [stations, setStations] = useState<Station[]>([]);
  const [edges, setEdges] = useState<TrackSegment[]>([]);
  const [loading, setLoading] = useState(true);

  // Dark Mode (persisted in localStorage, defaults to system preference if unset)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('metro_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  // PWA / Native APK Install Prompt State (hidden inside downloaded APK & standalone PWAs)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    isRunningInNativeOrStandaloneApp()
  );
  const [isIOS] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent);
  });
  const [showIOSInstallModal, setShowIOSInstallModal] = useState<boolean>(false);

  useEffect(() => {
    if (isRunningInNativeOrStandaloneApp()) {
      setIsStandalone(true);
    }
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (isRunningInNativeOrStandaloneApp()) {
        setIsStandalone(true);
        setInstallPrompt(null);
        return;
      }
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (isStandalone || isRunningInNativeOrStandaloneApp()) return;
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
      return;
    }
    setShowIOSInstallModal(true);
  };

  // Form State (Starts empty — no preloaded names or routes)
  const [friends, setFriends] = useState<FriendInput[]>([]);
  const [destinationId, setDestinationId] = useState<string>('');
  const [startTime, setStartTime] = useState<string>(() => getDefaultStartTime());
  const [timeMode, setTimeMode] = useState<TimeSchedulingMode>('depart');
  const [targetArrivalTime, setTargetArrivalTime] = useState<string>(() =>
    getDefaultTargetArrivalTime(90)
  );
  const [includeUnderConstruction, setIncludeUnderConstruction] = useState<boolean>(false);

  // Responsive Shell State (Bottom menu closed by default on mobile to show full map)
  const [desktopGroupOpen, setDesktopGroupOpen] = useState<boolean>(true);
  const [mobileTab, setMobileTab] = useState<MobileSheetTab>('members');
  const [mobilePanelOpen, setMobilePanelOpen] = useState<boolean>(false);
  const [memberDraft, setMemberDraft] = useState<MemberDraft | null>(null);

  // Map Interaction State (default 'inspect' shows station card on tap)
  const [clickMode, setClickMode] = useState<MapClickMode>({ type: 'inspect' });
  const [focusTarget, setFocusTarget] = useState<{ id: string; seq: number } | null>(null);
  const triggerFocusStation = useCallback((id: string) => {
    setFocusTarget((prev) => ({ id, seq: (prev?.seq || 0) + 1 }));
  }, []);
  const [fitTrigger, setFitTrigger] = useState<number>(0);

  const [mapNotice, setMapNotice] = useState<{
    message: string;
    undoFriends?: FriendInput[];
  } | null>(null);

  // Join En-Route Progressive Plan State
  const [progressivePlans, setProgressivePlans] = useState<ProgressivePlan[]>([]);
  const [selectedPlanIndex, setSelectedPlanIndex] = useState<number>(0);
  const [isPlanningProgressive, setIsPlanningProgressive] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [focusedFriendIndex, setFocusedFriendIndex] = useState<number | null>(null);

  // Auth, Profile, History & Previous Members State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [guestMode, setGuestMode] = useState<boolean>(false);
  const [showWebLanding, setShowWebLanding] = useState<boolean>(
    () => !isRunningInNativeOrStandaloneApp()
  );
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([]);
  const [savedMembers, setSavedMembers] = useState<SavedMemberItem[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Live Collaborative Room & Automatic GPS Stream State
  const [activeRoom, setActiveRoom] = useState<MeetupRoomState | null>(null);
  const [liveRoomModalOpen, setLiveRoomModalOpen] = useState(false);
  const [gpsTrackingEnabled, setGpsTrackingEnabled] = useState<boolean>(true);
  const stationsRef = useRef<Station[]>([]);
  stationsRef.current = stations;
  const activeRoomRef = useRef<MeetupRoomState | null>(null);
  activeRoomRef.current = activeRoom;
  const activePlanRef = useRef<ProgressivePlan | null>(null);
  const destinationIdRef = useRef<string>(destinationId);
  destinationIdRef.current = destinationId;
  const lastGpsSentRef = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const lastRoomPlanKeyRef = useRef<string>('');
  const [mapOverlayOpen, setMapOverlayOpen] = useState(false);
  const mapOverlayDismissRef = useRef<(() => void) | null>(null);
  const navTrailRef = useRef<string[]>(['root']);

  const requestSeqRef = useRef(0);
  const currentUserRef = useRef<UserProfile | null>(null);
  currentUserRef.current = currentUser;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const isAuthEntry = !currentUser && !guestMode && !showWebLanding;
      metaTheme.setAttribute(
        'content',
        darkMode ? '#0F172A' : isAuthEntry ? '#5B21B6' : '#4F46E5'
      );
    }
    try {
      localStorage.setItem('metro_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [darkMode, currentUser, guestMode, showWebLanding]);

  const stationNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of stations) m.set(s.id, s.name);
    return m;
  }, [stations]);

  const stationNameByIdRef = useRef<Map<string, string>>(stationNameById);
  stationNameByIdRef.current = stationNameById;

  const runPlanner = useCallback(
    async (
      targetFriends: FriendInput[],
      targetDestId: string,
      includeUC: boolean,
      shouldFitMap: boolean,
      skipHistorySave = false
    ) => {
      const seq = ++requestSeqRef.current;
      lastRoomPlanKeyRef.current = JSON.stringify({
        f: targetFriends,
        d: targetDestId,
        uc: includeUC,
      });
      setErrorMessage(null);
      setFocusedFriendIndex(null);
      setIsPlanningProgressive(true);

      try {
        const plans = await api.planProgressiveMeetup({
          friends: targetFriends,
          destination_station_id: targetDestId,
          max_plans: 3,
          include_under_construction: includeUC ? true : null,
        });
        if (seq !== requestSeqRef.current) return;
        setProgressivePlans(plans);
        setSelectedPlanIndex(0);
        if (shouldFitMap) {
          setFitTrigger((n) => n + 1);
        }

        // Persist search history & previous members when logged in
        if (!skipHistorySave && currentUserRef.current && plans.length > 0) {
          const topPlan = plans[0];
          const namesMap = stationNameByIdRef.current;
          api
            .recordSearchHistory({
              friends: targetFriends.map((f) => ({
                name: f.name,
                origin_station_id: f.origin_station_id,
                origin_station_name: namesMap.get(f.origin_station_id) || f.origin_station_id,
              })),
              destination_station_id: targetDestId,
              destination_station_name:
                topPlan.destination_station?.name || namesMap.get(targetDestId) || targetDestId,
              plan_title: topPlan.plan_title,
              total_detour_min: topPlan.total_detour_min,
            })
            .then((savedRes) => {
              setSavedMembers(savedRes.saved_members);
              setSearchHistory((prev) => {
                const filtered = prev.filter((item) => item.id !== savedRes.history_item.id);
                return [savedRes.history_item, ...filtered];
              });
            })
            .catch(() => {
              // Background history sync should never disrupt routing
            });
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        console.error('Progressive planning failed:', err);
        setErrorMessage(
          err.message || 'Could not plan join en-route plan. Ensure at least 2 valid members are selected.'
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setIsPlanningProgressive(false);
        }
      }
    },
    []
  );

  const syncRoutesIfReady = useCallback(
    (
      nextFriends: FriendInput[],
      nextDestId: string,
      nextUC: boolean,
      shouldFit = false
    ) => {
      if (
        nextFriends.length >= 2 &&
        nextDestId &&
        nextFriends.every((f) => Boolean(f.origin_station_id) && f.origin_station_id !== nextDestId)
      ) {
        runPlanner(nextFriends, nextDestId, nextUC, shouldFit);
      } else {
        setProgressivePlans([]);
      }
    },
    [runPlanner]
  );

  const loadUserWorkspaceData = useCallback(async () => {
    try {
      const [me, hist, mems] = await Promise.all([
        api.fetchCurrentUser(),
        api.fetchSearchHistory(),
        api.fetchSavedMembers(),
      ]);
      setCurrentUser(me);
      setSearchHistory(hist);
      setSavedMembers(mems);
    } catch {
      api.logoutUser();
      setCurrentUser(null);
      setSearchHistory([]);
      setSavedMembers([]);
    }
  }, []);

  const applyRoomStateToPlanner = useCallback(
    (room: MeetupRoomState, shouldFit = false) => {
      const nextFriends: FriendInput[] = room.members
        .filter((m) => Boolean(m.origin_station_id))
        .map((m) => ({
          name: m.member_name,
          origin_station_id: m.origin_station_id,
          reach_buffer_min: m.reach_buffer_min || 0,
        }));
      const nextDest = room.destination_station_id || '';
      const nextUC = Boolean(room.include_under_construction);
      const nextMode: TimeSchedulingMode = room.time_mode === 'arrive' ? 'arrive' : 'depart';
      const routeKey = JSON.stringify({ f: nextFriends, d: nextDest, uc: nextUC });

      setFriends(nextFriends);
      if (nextDest) setDestinationId(nextDest);
      if (room.start_time) setStartTime(room.start_time);
      setTimeMode(nextMode);
      if (room.target_arrival_time) setTargetArrivalTime(room.target_arrival_time);
      if (nextUC) setIncludeUnderConstruction(true);

      if (shouldFit || routeKey !== lastRoomPlanKeyRef.current) {
        lastRoomPlanKeyRef.current = routeKey;
        syncRoutesIfReady(nextFriends, nextDest, nextUC, shouldFit);
      }
    },
    [syncRoutesIfReady]
  );

  useEffect(() => {
    if (!activeRoom?.room_code) return;
    const unsubscribe = api.subscribeLiveRoom(activeRoom.room_code, (updated) => {
      setActiveRoom(updated);
      applyRoomStateToPlanner(updated, false);
    });
    return unsubscribe;
  }, [activeRoom?.room_code]); // eslint-disable-line react-hooks/exhaustive-deps

  // Automatically watch user GPS when inside a Live Room & auto-calculate distance / current station / time left
  useEffect(() => {
    if (
      !activeRoom?.room_code ||
      !gpsTrackingEnabled ||
      stations.length === 0 ||
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator)
    ) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const room = activeRoomRef.current;
        if (!room) return;
        const clientId = api.getLiveRoomClientId();
        const myMember = room.members.find((m) => m.client_id === clientId);
        if (!myMember) return;

        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const now = Date.now();
        const prev = lastGpsSentRef.current;
        const movedKm = prev ? haversineDistanceKm(prev.lat, prev.lng, lat, lng) : Infinity;
        if (prev && movedKm < 0.04 && now - prev.at < 8000) {
          return;
        }
        lastGpsSentRef.current = { lat, lng, at: now };

        const nearest = findNearestStation(stationsRef.current, lat, lng);
        if (!nearest) return;

        const destId = destinationIdRef.current || room.destination_station_id;
        const destStation = destId ? stationsRef.current.find((s) => s.id === destId) : null;
        const distToDestKm =
          destStation && destStation.latitude != null && destStation.longitude != null
            ? haversineDistanceKm(lat, lng, destStation.latitude, destStation.longitude)
            : Infinity;

        let nextStatus = myMember.status;
        const nextOriginId = myMember.origin_station_id || nearest.station.id;
        let nextReachBuf = myMember.reach_buffer_min;

        if (destStation && distToDestKm <= 0.32) {
          nextStatus = 'arrived';
          nextReachBuf = 0;
        } else {
          const plan = activePlanRef.current;
          const itin = plan?.person_itineraries.find(
            (p) => p.friend_name.trim().toLowerCase() === myMember.member_name.trim().toLowerCase()
          );
          const onCorridor = Boolean(
            itin && itin.full_path_stations.some((st) => st.id === nearest.station.id)
          );
          if (nearest.distanceKm <= 0.45 && (onCorridor || myMember.status === 'boarded')) {
            nextStatus = 'boarded';
            nextReachBuf = 0;
          } else if (nearest.distanceKm <= 35) {
            const originSt = stationsRef.current.find((s) => s.id === nextOriginId);
            const distToOriginKm =
              originSt && originSt.latitude != null && originSt.longitude != null
                ? haversineDistanceKm(lat, lng, originSt.latitude, originSt.longitude)
                : nearest.distanceKm;
            nextReachBuf = estimateApproachMinutes(distToOriginKm);
            nextStatus = 'heading';
          }
        }

        void api
          .upsertLiveRoomMember(room.room_code, {
            client_id: clientId,
            member_name: myMember.member_name,
            origin_station_id: nextOriginId,
            reach_buffer_min: nextReachBuf,
            status: nextStatus,
            latitude: lat,
            longitude: lng,
            nearest_station_id: nearest.station.id,
            nearest_station_distance_km: Number(nearest.distanceKm.toFixed(2)),
            location_updated_at: new Date().toISOString(),
          })
          .then((updatedRoom) => {
            setActiveRoom(updatedRoom);
          })
          .catch(() => {
            // Transient background GPS update retry on next watchPosition tick
          });
      },
      () => {
        // Ignore watch errors silently; user can toggle GPS or keep planned station
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeRoom?.room_code, gpsTrackingEnabled, stations.length]);

  useEffect(() => {
    async function init() {
      try {
        const [s, e] = await Promise.all([api.fetchStations(), api.fetchEdges()]);
        setStations(s);
        setEdges(e);
        if (await api.hasStoredSession()) {
          await loadUserWorkspaceData();
        }

        const { sharedPlan, roomCode } = decodeSharedUrlParams();
        if (roomCode) {
          setGuestMode(true);
          try {
            const fetchedRoom = await api.fetchLiveRoom(roomCode);
            setActiveRoom(fetchedRoom);
            applyRoomStateToPlanner(fetchedRoom, true);
            setLiveRoomModalOpen(true);
          } catch {
            setMapNotice({ message: `Live Room ${roomCode} not found or expired.` });
          }
        } else if (sharedPlan) {
          setGuestMode(true);
          const nextUC = Boolean(sharedPlan.includeUnderConstruction);
          setFriends(sharedPlan.friends);
          setDestinationId(sharedPlan.destinationId);
          if (sharedPlan.startTime) setStartTime(sharedPlan.startTime);
          if (sharedPlan.timeMode === 'arrive') {
            setTimeMode('arrive');
          }
          if (sharedPlan.targetArrivalTime) {
            setTargetArrivalTime(sharedPlan.targetArrivalTime);
          }
          if (nextUC) setIncludeUnderConstruction(true);
          runPlanner(sharedPlan.friends, sharedPlan.destinationId, nextUC, true, true);
          setMapNotice({ message: 'Loaded shared meetup plan!' });
        }
      } catch (err) {
        console.error('Failed to init:', err);
        setErrorMessage('Could not load metro network from API. Please verify backend is running.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAuthSuccess = async (res: AuthResponse) => {
    setCurrentUser(res.user);
    setGuestMode(false);
    setAuthModalOpen(false);
    setMapNotice({ message: `Signed in as ${res.user.name}` });
    try {
      const [hist, mems] = await Promise.all([api.fetchSearchHistory(), api.fetchSavedMembers()]);
      setSearchHistory(hist);
      setSavedMembers(mems);
    } catch {
      // Fresh accounts start empty cleanly
    }
  };

  const handleLogout = () => {
    api.logoutUser();
    setCurrentUser(null);
    setGuestMode(false);
    setShowWebLanding(!isStandalone);
    setAuthInitialMode('login');
    setSearchHistory([]);
    setSavedMembers([]);
    setProfileModalOpen(false);
    setMapNotice({ message: 'Signed out' });
  };

  const handleSaveSingleMember = useCallback(async (memberName: string, stationId: string) => {
    if (!currentUserRef.current || !memberName.trim() || !stationId) return;
    try {
      const updatedList = await api.upsertSavedMember(memberName.trim(), stationId);
      setSavedMembers(updatedList);
    } catch {
      // Ignore background save errors cleanly
    }
  }, []);

  const handleDeleteSavedMember = useCallback(async (memberId: number) => {
    try {
      await api.deleteSavedMember(memberId);
      setSavedMembers((prev) => prev.filter((m) => m.id !== memberId));
    } catch {
      // Ignore errors
    }
  }, []);

  const handleDeleteHistoryItem = async (itemId: number) => {
    try {
      await api.deleteSearchHistoryItem(itemId);
      setSearchHistory((prev) => prev.filter((h) => h.id !== itemId));
    } catch {
      // Ignore
    }
  };

  const handleClearHistory = async () => {
    try {
      await api.clearAllSearchHistory();
      setSearchHistory([]);
    } catch {
      // Ignore
    }
  };

  const handleLoadHistoryItem = (item: SearchHistoryItem) => {
    const restoredFriends: FriendInput[] = item.friends.map((f) => ({
      name: f.name,
      origin_station_id: f.origin_station_id,
    }));
    const destStation = stations.find((s) => s.id === item.destination_station_id);
    const anyUC =
      Boolean(destStation?.is_under_construction) ||
      restoredFriends.some((f) => stations.find((s) => s.id === f.origin_station_id)?.is_under_construction);
    const nextUC = anyUC ? true : includeUnderConstruction;
    if (anyUC) setIncludeUnderConstruction(true);

    setFriends(restoredFriends);
    setDestinationId(item.destination_station_id);
    setProfileModalOpen(false);
    setMobilePanelOpen(false);
    setMapNotice({ message: `Loaded trip to ${item.destination_station_name}` });
    runPlanner(restoredFriends, item.destination_station_id, nextUC, true, true);
  };

  const toggleMobileTab = (tab: MobileSheetTab) => {
    if (!mobilePanelOpen) {
      setMobileTab(tab);
      setMobilePanelOpen(true);
    } else if (mobileTab === tab) {
      setMobilePanelOpen(false);
    } else {
      setMobileTab(tab);
    }
  };

  const handleAddMemberAtStation = (station: Station) => {
    if (station.id === destinationId) {
      setErrorMessage(
        `${station.name} is the Destination. Pick a different starting station or change Destination first.`
      );
      return;
    }

    const nextUC = station.is_under_construction ? true : includeUnderConstruction;
    if (station.is_under_construction) {
      setIncludeUnderConstruction(true);
    }

    // If user already typed a name in the composer and tapped "Pick on Map", finish saving cleanly
    if (memberDraft?.open && memberDraft.name.trim()) {
      const prevFriends = [...friends];
      const newName = memberDraft.name.trim();
      const updated = [...friends, { name: newName, origin_station_id: station.id }];
      setFriends(updated);
      setMemberDraft(null);
      setClickMode({ type: 'inspect' });
      setErrorMessage(null);
      setMapNotice({
        message: `Added ${newName} at ${station.name}`,
        undoFriends: prevFriends,
      });
      handleSaveSingleMember(newName, station.id);
      syncRoutesIfReady(updated, destinationId, nextUC, false);
      return;
    }

    // Otherwise pre-fill station and open composer so user enters Name + confirms right there
    setMemberDraft((prev) => ({
      open: true,
      name: '',
      stationId: station.id,
      seq: (prev?.seq || 0) + 1,
    }));
    setClickMode({ type: 'inspect' });
    setErrorMessage(null);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileTab('members');
      setMobilePanelOpen(true);
    } else {
      setDesktopGroupOpen(true);
    }
  };

  const handleAssignFriendOrigin = (friendIndex: number, station: Station) => {
    if (station.id === destinationId) {
      setErrorMessage(`${station.name} is the Destination. Pick a different origin station.`);
      return;
    }
    const updated = [...friends];
    if (!updated[friendIndex]) return;
    const friendName = updated[friendIndex].name || `Member ${friendIndex + 1}`;
    updated[friendIndex] = { ...updated[friendIndex], origin_station_id: station.id };

    const nextUC = station.is_under_construction ? true : includeUnderConstruction;
    if (station.is_under_construction) {
      setIncludeUnderConstruction(true);
    }

    setFriends(updated);
    setClickMode({ type: 'inspect' });
    setErrorMessage(null);
    setMapNotice({
      message: `Moved ${friendName} to ${station.name}`,
    });
    syncRoutesIfReady(updated, destinationId, nextUC, false);
  };

  const handleSetDestination = (station: Station) => {
    const conflict = friends.find((f) => f.origin_station_id === station.id);
    if (conflict) {
      setErrorMessage(
        `${conflict.name || 'A member'} starts at ${station.name}. Move them first before setting it as Destination.`
      );
      return;
    }
    const nextUC = station.is_under_construction ? true : includeUnderConstruction;
    if (station.is_under_construction) {
      setIncludeUnderConstruction(true);
    }
    setDestinationId(station.id);
    setClickMode({ type: 'inspect' });
    setErrorMessage(null);
    setMapNotice({
      message: `Destination set to ${station.name}`,
    });
    syncRoutesIfReady(friends, station.id, nextUC, false);
  };

  const handleFriendsChange = (updated: FriendInput[]) => {
    let nextUC = includeUnderConstruction;
    for (const f of updated) {
      const st = stations.find((s) => s.id === f.origin_station_id);
      if (st?.is_under_construction && !nextUC) {
        nextUC = true;
        setIncludeUnderConstruction(true);
      }
    }
    setFriends(updated);
    syncRoutesIfReady(updated, destinationId, nextUC, false);
  };

  const handleDestinationChange = (stationId: string): boolean => {
    if (!stationId) {
      setDestinationId('');
      setErrorMessage(null);
      syncRoutesIfReady(friends, '', includeUnderConstruction, false);
      return false;
    }
    const conflict = friends.find((f) => f.origin_station_id === stationId);
    if (conflict) {
      setErrorMessage(
        `${conflict.name || 'A member'} already starts at ${stationNameById.get(stationId) || stationId}.`
      );
      return false;
    }
    const st = stations.find((s) => s.id === stationId);
    const nextUC = st?.is_under_construction ? true : includeUnderConstruction;
    if (st?.is_under_construction) {
      setIncludeUnderConstruction(true);
    }
    setDestinationId(stationId);
    setErrorMessage(null);
    syncRoutesIfReady(friends, stationId, nextUC, false);
    return true;
  };

  const handleToggleUnderConstruction = () => {
    const nextUC = !includeUnderConstruction;
    setIncludeUnderConstruction(nextUC);
    syncRoutesIfReady(friends, destinationId, nextUC, false);
  };

  const activeProgressivePlan =
    progressivePlans.length > 0
      ? progressivePlans[Math.min(selectedPlanIndex, progressivePlans.length - 1)]
      : null;
  activePlanRef.current = activeProgressivePlan;

  const effectiveStartTime = useMemo(
    () =>
      computeEffectiveStartTime(
        timeMode,
        startTime,
        targetArrivalTime,
        activeProgressivePlan?.total_arrival_clock_min
      ),
    [timeMode, startTime, targetArrivalTime, activeProgressivePlan?.total_arrival_clock_min]
  );

  const liveTelemetries = useMemo(() => {
    if (!activeRoom || stations.length === 0) return [];
    const destId = destinationId || activeRoom.destination_station_id || '';
    return activeRoom.members.map((member) =>
      computeMemberLiveTelemetry(
        member,
        destId,
        activeProgressivePlan,
        stations,
        edges,
        includeUnderConstruction
      )
    );
  }, [activeRoom, destinationId, activeProgressivePlan, stations, edges, includeUnderConstruction]);

  const handleScheduleChange = (nextMode: TimeSchedulingMode, nextValue: string) => {
    setTimeMode(nextMode);
    if (nextMode === 'depart') {
      setStartTime(nextValue);
      if (activeRoom) {
        void api.updateLiveRoomSettings(activeRoom.room_code, {
          time_mode: nextMode,
          start_time: nextValue,
        });
      }
    } else {
      setTargetArrivalTime(nextValue);
      if (activeRoom) {
        void api.updateLiveRoomSettings(activeRoom.room_code, {
          time_mode: nextMode,
          target_arrival_time: nextValue,
        });
      }
    }
  };

  const validMemberCount = friends.filter((f) => Boolean(f.origin_station_id)).length;
  const isReadyForRoutes = validMemberCount >= 2 && Boolean(destinationId);

  const destinationName = stationNameById.get(destinationId) || 'No destination';

  const applyNavKeyToState = useCallback((restoreKey: string) => {
    if (restoreKey === 'root') {
      setShowWebLanding(true);
    } else if (restoreKey === 'gate:auth') {
      setShowWebLanding(false);
    }
    setShowIOSInstallModal(restoreKey === 'modal:install');
    setLiveRoomModalOpen(restoreKey === 'modal:live');
    setProfileModalOpen(restoreKey === 'modal:profile');
    setAuthModalOpen(restoreKey === 'modal:auth');
    if (restoreKey.startsWith('sheet:')) {
      setMobilePanelOpen(true);
      setMobileTab(restoreKey.slice(6) as MobileSheetTab);
    } else {
      setMobilePanelOpen(false);
    }
    if (restoreKey !== 'mode:pick') {
      setClickMode({ type: 'inspect' });
    }
    if (restoreKey !== 'mode:focus') {
      setFocusedFriendIndex(null);
    }
    if (restoreKey !== 'map:overlay') {
      mapOverlayDismissRef.current?.();
    }
  }, []);

  const isMainUiActive = !loading && Boolean(currentUser || guestMode);
  const isNavReady = !loading;
  const activeNavKey = useMemo(() => {
    if (loading) return 'root';
    if (!currentUser && !guestMode) {
      return !showWebLanding && !isStandalone ? 'gate:auth' : 'root';
    }
    if (showIOSInstallModal) return 'modal:install';
    if (liveRoomModalOpen) return 'modal:live';
    if (profileModalOpen) return 'modal:profile';
    if (authModalOpen) return 'modal:auth';
    if (mobilePanelOpen) return `sheet:${mobileTab}`;
    if (clickMode.type !== 'inspect') return 'mode:pick';
    if (focusedFriendIndex !== null) return 'mode:focus';
    if (mapOverlayOpen) return 'map:overlay';
    return 'root';
  }, [
    loading,
    currentUser,
    guestMode,
    showWebLanding,
    isStandalone,
    showIOSInstallModal,
    liveRoomModalOpen,
    profileModalOpen,
    authModalOpen,
    mobilePanelOpen,
    mobileTab,
    clickMode.type,
    focusedFriendIndex,
    mapOverlayOpen,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isNavReady) return;
    if (isMainUiActive && navTrailRef.current[navTrailRef.current.length - 1] === 'gate:auth') {
      const drop = navTrailRef.current.length - 1;
      navTrailRef.current = ['root'];
      if (drop > 0) {
        window.history.go(-drop);
      }
      return;
    }
    const trail = navTrailRef.current;
    const currentDepth = trail.length - 1;
    const topKey = trail[currentDepth];
    if (activeNavKey === topKey) return;

    if (activeNavKey === 'root') {
      navTrailRef.current = ['root'];
      if (currentDepth > 0) {
        window.history.go(-currentDepth);
      }
      return;
    }

    if (topKey === 'map:overlay') {
      navTrailRef.current = [...trail.slice(0, -1), activeNavKey];
      window.history.replaceState({ dmmDepth: currentDepth }, '');
      return;
    }

    const nextTrail = [...trail, activeNavKey];
    navTrailRef.current = nextTrail;
    window.history.pushState({ dmmDepth: nextTrail.length - 1 }, '');
  }, [activeNavKey, isNavReady, isMainUiActive]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof window.history.state?.dmmDepth !== 'number') {
      window.history.replaceState({ ...(window.history.state || {}), dmmDepth: 0 }, '');
    }
    const onPopState = (ev: PopStateEvent) => {
      const targetDepth = typeof ev.state?.dmmDepth === 'number' ? ev.state.dmmDepth : 0;
      const currentDepth = navTrailRef.current.length - 1;
      if (targetDepth >= currentDepth) return;
      const trimmed = navTrailRef.current.slice(0, targetDepth + 1);
      navTrailRef.current = trimmed.length > 0 ? trimmed : ['root'];
      const restoreKey = navTrailRef.current[navTrailRef.current.length - 1] || 'root';
      applyNavKeyToState(restoreKey);
    };
    (window as { __handleAndroidBack?: () => boolean }).__handleAndroidBack = () => {
      const authBackEv = new CustomEvent('dmm:auth-back', { cancelable: true });
      window.dispatchEvent(authBackEv);
      if (authBackEv.defaultPrevented) {
        return true;
      }
      if (navTrailRef.current.length > 1) {
        window.history.back();
        return true;
      }
      return false;
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      delete (window as { __handleAndroidBack?: () => boolean }).__handleAndroidBack;
    };
  }, [applyNavKeyToState]);

  const iosInstallModal = showIOSInstallModal ? (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            Get Metro Meetup Mobile App
          </h3>
          <button
            type="button"
            onClick={() => setShowIOSInstallModal(false)}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {isIOS ? (
          <>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Install this planner on your iPhone/iPad home screen so it launches full screen and works completely offline in the metro:
            </p>
            <ol className="text-xs text-slate-700 dark:text-slate-200 space-y-2 bg-slate-50 dark:bg-slate-800/80 p-3 rounded-xl">
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
                <span>Tap Safari&apos;s <Share className="w-3.5 h-3.5 inline text-indigo-600 dark:text-indigo-400" /> <strong>Share</strong> button</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
                <span>Scroll down &amp; tap <strong>Add to Home Screen</strong></span>
              </li>
            </ol>
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Download the standalone <strong>Android APK</strong> (built via Capacitor) or add the PWA from Chrome&apos;s menu (&vellip; &rarr; <strong>Install app</strong>):
            </p>
            <a
              href="https://github.com/Syntax-Error-Mega-Projects/delhi-metro-meetup/releases/latest/download/delhi-metro-meetup-debug.apk"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>Download Android APK</span>
            </a>
          </div>
        )}
        <button
          type="button"
          onClick={() => setShowIOSInstallModal(false)}
          className="w-full py-2 bg-slate-900 dark:bg-indigo-600 text-white rounded-xl text-xs font-bold"
        >
          Got it
        </button>
      </div>
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center gap-3 text-indigo-600 dark:text-indigo-400 bg-slate-50 dark:bg-slate-950">
        <Loader2 className="w-8 h-8 animate-spin" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Loading Delhi-NCR Metro map...
        </p>
      </div>
    );
  }

  if (!currentUser && !guestMode) {
    if (showWebLanding && !isStandalone) {
      return (
        <WebLandingPage
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onLogin={() => {
            setAuthInitialMode('login');
            setShowWebLanding(false);
          }}
          onSignUp={() => {
            setAuthInitialMode('register');
            setShowWebLanding(false);
          }}
          onUseWeb={() => setGuestMode(true)}
        />
      );
    }
    return (
      <>
        <AuthModal
          initialMode={authInitialMode}
          stations={stations}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          canInstall={!isStandalone}
          onInstallClick={handleInstallClick}
          onSuccess={handleAuthSuccess}
          onBack={!isStandalone ? () => setShowWebLanding(true) : undefined}
          onContinueGuest={() => setGuestMode(true)}
        />
        {iosInstallModal}
      </>
    );
  }

  const renderSchedulePicker = (compactMobile: boolean) => (
    <div
      className={`items-center gap-0.5 border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 ${
        compactMobile
          ? 'flex sm:hidden bg-white/95 dark:bg-slate-900/95 rounded-xl shadow'
          : 'hidden sm:flex bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0'
      }`}
    >
      <button
        type="button"
        onClick={() =>
          handleScheduleChange(
            timeMode === 'depart' ? 'arrive' : 'depart',
            timeMode === 'depart' ? targetArrivalTime : startTime
          )
        }
        className={`px-1.5 py-0.5 rounded-lg text-[10px] font-extrabold flex items-center gap-0.5 transition-colors ${
          timeMode === 'arrive'
            ? 'bg-emerald-600 text-white'
            : 'text-indigo-700 dark:text-indigo-300 hover:bg-white/70 dark:hover:bg-slate-700'
        }`}
        title={
          timeMode === 'arrive'
            ? 'Reach-by target active (tap to switch to Leave time)'
            : 'Leave time active (tap to switch to Reach-by time)'
        }
      >
        <Clock className="w-2.5 h-2.5 shrink-0" />
        <span>{timeMode === 'arrive' ? 'Reach' : 'Leave'}</span>
      </button>
      <input
        type="time"
        value={timeMode === 'arrive' ? targetArrivalTime : startTime}
        onChange={(e) => handleScheduleChange(timeMode, e.target.value)}
        className="bg-transparent text-[11px] font-bold text-slate-800 dark:text-slate-100 focus:outline-none w-[62px] sm:w-[70px] pr-1"
        aria-label={timeMode === 'arrive' ? 'Target reach time at destination' : 'Departure time'}
      />
    </div>
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 flex flex-col overflow-hidden overscroll-none">
      {/* Compact Top App Header */}
      <header className="h-12 shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 flex items-center justify-between gap-2 z-30 overflow-hidden">
        <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
          <img
            src="./icons/icon-192.png"
            alt="Metro Meetup logo"
            className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-[14px] sm:text-base font-extrabold text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap">
              <span className="sm:hidden">Metro Meetup</span>
              <span className="hidden sm:inline">Delhi-NCR Metro Meetup</span>
            </h1>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 hidden md:block truncate">
              {stations.length} stations • En-route zero-U-turn convergence planner
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Install / APK Button (shown when not already running standalone) */}
          {!isStandalone && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-2 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10.5px] sm:text-[11px] font-bold flex items-center gap-1 shadow-sm transition-colors shrink-0"
              title="Install PWA or download Android APK"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{installPrompt ? 'Install' : 'App / APK'}</span>
            </button>
          )}

          {/* Dark Mode Toggle */}
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors shrink-0"
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {/* Desktop/Tablet Departure or Target Reach Time Picker (mobile moves neatly onto map sub-row) */}
          {renderSchedulePicker(false)}

          {/* Live Room Button */}
          <button
            type="button"
            onClick={() => setLiveRoomModalOpen(true)}
            className={`px-2 py-1.5 rounded-lg text-[10.5px] sm:text-[11px] font-bold flex items-center gap-1 border transition-colors shrink-0 ${
              activeRoom
                ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-violet-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
            }`}
            title={activeRoom ? `Connected to Live Room ${activeRoom.room_code}` : 'Start or join Live Meetup Room'}
          >
            <Radio className={`w-3.5 h-3.5 ${activeRoom ? 'text-emerald-500 animate-pulse' : 'text-violet-600 dark:text-violet-400'}`} />
            <span className="hidden sm:inline">{activeRoom ? activeRoom.room_code : 'Live'}</span>
          </button>

          <button
            type="button"
            onClick={() => setFitTrigger((n) => n + 1)}
            className="hidden sm:flex px-2.5 py-1.5 bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800 rounded-lg text-[11px] font-bold items-center gap-1 transition-colors shrink-0"
            title="Fit active group and routes on map"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Fit Map</span>
          </button>

          {/* Top-Right Profile (when signed in) or Login/Register button */}
          {currentUser ? (
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="flex items-center gap-1.5 pl-1 pr-2 sm:pr-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-full transition-colors shrink-0"
              title={`Profile (${currentUser.name})`}
              aria-label="Open profile"
            >
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                {currentUser.name.charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:inline text-[11px] font-bold text-slate-800 dark:text-slate-100 max-w-[90px] truncate">
                {currentUser.name.split(' ')[0]}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shadow-sm transition-colors shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Shell */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row relative">
        {/* DESKTOP LEFT SIDEBAR */}
        <aside className="hidden lg:flex lg:w-[410px] xl:w-[440px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex-col min-h-0 z-20">
          {/* Compact Group Summary / Collapsible Editor */}
          <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 p-3 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                {friends.length === 0 ? (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Tap any station on the map to add members
                  </span>
                ) : (
                  friends.map((f, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => f.origin_station_id && triggerFocusStation(f.origin_station_id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-300"
                      title={stationNameById.get(f.origin_station_id) || 'Unassigned'}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: getFriendColor(idx) }}
                      />
                      <span className="truncate max-w-[70px]">{f.name || `M${idx + 1}`}</span>
                    </button>
                  ))
                )}
                {destinationId && (
                  <>
                    <span className="text-slate-400 text-xs">→</span>
                    <button
                      type="button"
                      onClick={() => triggerFocusStation(destinationId)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
                    >
                      <MapPin className="w-3 h-3" />
                      <span className="truncate max-w-[110px]">{destinationName}</span>
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDesktopGroupOpen((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {desktopGroupOpen ? 'Done' : 'Edit'}
              </button>
            </div>

            {desktopGroupOpen && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                <FriendInputList
                  friends={friends}
                  stations={stations}
                  onChange={handleFriendsChange}
                  pickingFriendIndex={clickMode.type === 'pick_origin' ? clickMode.friendIndex : null}
                  onPickFromMap={(index) =>
                    setClickMode(
                      clickMode.type === 'pick_origin' && clickMode.friendIndex === index
                        ? { type: 'inspect' }
                        : { type: 'pick_origin', friendIndex: index }
                    )
                  }
                  onFocusStation={triggerFocusStation}
                  draftTrigger={memberDraft}
                  destinationId={destinationId}
                  currentUser={currentUser}
                  savedMembers={savedMembers}
                  onMemberSaved={handleSaveSingleMember}
                  onDeleteSavedMember={handleDeleteSavedMember}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onPickNewMemberStationOnMap={(draftName) => {
                    setMemberDraft((prev) => ({
                      open: true,
                      name: draftName,
                      stationId: '',
                      seq: (prev?.seq || 0) + 1,
                    }));
                    setClickMode({ type: 'add_member' });
                  }}
                  onDraftCancel={() => setMemberDraft(null)}
                />

                <DestinationSelect
                  stations={stations}
                  value={destinationId}
                  onChange={(id) => {
                    handleDestinationChange(id);
                    if (activeRoom && id) {
                      void api.updateLiveRoomSettings(activeRoom.room_code, { destination_station_id: id });
                    }
                  }}
                  isPickingOnMap={clickMode.type === 'set_destination'}
                  onPickFromMap={() =>
                    setClickMode(
                      clickMode.type === 'set_destination'
                        ? { type: 'inspect' }
                        : { type: 'set_destination' }
                    )
                  }
                  onFocusStation={triggerFocusStation}
                  friends={friends}
                  includeUnderConstruction={includeUnderConstruction}
                  timeMode={timeMode}
                  departTime={startTime}
                  targetArrivalTime={targetArrivalTime}
                  onChangeSchedule={handleScheduleChange}
                />
              </div>
            )}
          </div>

          {/* Desktop Scrollable Results Area (Join En-Route Only) */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-white dark:bg-slate-950/60">
            {errorMessage && (
              <div className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 rounded-xl p-2.5 text-xs font-semibold flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
                <button type="button" onClick={() => setErrorMessage(null)}>
                  <X className="w-4 h-4 text-red-500" />
                </button>
              </div>
            )}

            {!isReadyForRoutes ? (
              <div className="space-y-3">
                <div className="bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <div className="font-bold text-slate-800 dark:text-slate-100">How to plan your Join En-Route plan:</div>
                  <div className="flex items-center gap-2">
                    <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${validMemberCount >= 2 ? 'bg-emerald-600 text-white' : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'}`}>
                      1
                    </span>
                    <span>
                      Add <strong>2+ members</strong> with their names &amp; stations ({validMemberCount}/2 added)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${destinationId ? 'bg-emerald-600 text-white' : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'}`}>
                      2
                    </span>
                    <span>
                      Pick a <strong>Destination</strong> ({destinationId ? destinationName : 'not selected'})
                    </span>
                  </div>
                </div>
                {validMemberCount >= 2 && !destinationId && (
                  <DestinationSuggestPanel
                    friends={friends}
                    stations={stations}
                    selectedDestinationId={destinationId}
                    includeUnderConstruction={includeUnderConstruction}
                    onSelectDestination={handleDestinationChange}
                  />
                )}
              </div>
            ) : (
              <ProgressivePlanPanel
                plans={progressivePlans}
                selectedPlanIndex={selectedPlanIndex}
                onSelectPlan={(idx) => {
                  setSelectedPlanIndex(idx);
                  setFocusedFriendIndex(null);
                  setFitTrigger((n) => n + 1);
                }}
                focusedFriendIndex={focusedFriendIndex}
                onFocusFriend={setFocusedFriendIndex}
                onFocusStation={triggerFocusStation}
                edges={edges}
                friends={friends}
                includeUnderConstruction={includeUnderConstruction}
                activeRoomCode={activeRoom?.room_code || null}
                onOpenLiveRoom={() => setLiveRoomModalOpen(true)}
                startTime={effectiveStartTime}
                timeMode={timeMode}
                targetArrivalTime={targetArrivalTime}
                isLoading={isPlanningProgressive}
              />
            )}
          </div>
        </aside>

        {/* INTERACTIVE MAP VIEWPORT */}
        <main className="flex-1 min-h-0 relative w-full h-full">
          {/* Floating Map Action Toast with Undo */}
          {mapNotice && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur border border-slate-700 text-white px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 shadow-xl">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-semibold leading-snug">{mapNotice.message}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {mapNotice.undoFriends && (
                  <button
                    type="button"
                    onClick={() => {
                      const prev = mapNotice.undoFriends!;
                      setFriends(prev);
                      setMapNotice(null);
                      syncRoutesIfReady(prev, destinationId, includeUnderConstruction, false);
                    }}
                    className="px-2 py-0.5 bg-slate-700 hover:bg-slate-600 rounded-lg font-bold flex items-center gap-1"
                  >
                    <Undo2 className="w-3 h-3" />
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMapNotice(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Floating focused-friend reset pill on map */}
          {focusedFriendIndex !== null && friends[focusedFriendIndex] && (
            <div className="absolute top-[98px] sm:top-14 left-2.5 z-20 bg-indigo-600 text-white px-2.5 py-1 rounded-xl shadow-lg text-[11px] font-bold flex items-center gap-1.5">
              <span>{friends[focusedFriendIndex].name || `Member ${focusedFriendIndex + 1}`}&apos;s route</span>
              <button
                type="button"
                onClick={() => setFocusedFriendIndex(null)}
                className="bg-white/20 hover:bg-white/30 px-1.5 py-0.5 rounded text-[10px]"
              >
                Show All
              </button>
            </div>
          )}

          {/* Mobile inline error banner above map */}
          {errorMessage && !mobilePanelOpen && (
            <div className="lg:hidden absolute top-12 left-3 right-3 z-30 bg-red-600 text-white px-3 py-2 rounded-xl text-xs font-semibold flex items-start justify-between gap-2 shadow-lg">
              <span className="leading-snug">{errorMessage}</span>
              <button type="button" onClick={() => setErrorMessage(null)}>
                <X className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}

          {/* Floating Live GPS Member Telemetry Ticker above Map */}
          {activeRoom && liveTelemetries.length > 0 && !mobilePanelOpen && !liveRoomModalOpen && (
            <div className="absolute bottom-2.5 right-2.5 z-20 max-w-[calc(100%-5rem)] flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-emerald-200 dark:border-emerald-800 rounded-xl px-2 py-1.5 shadow-lg">
              <button
                type="button"
                onClick={() => setLiveRoomModalOpen(true)}
                className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-extrabold flex items-center gap-1 shrink-0"
                title="Open Live Room tracker"
              >
                <Radio className="w-3 h-3 animate-pulse" />
                <span>{activeRoom.room_code}</span>
              </button>
              {liveTelemetries.map((t, idx) => (
                <button
                  key={t.clientId}
                  type="button"
                  onClick={() => {
                    if (t.nearestStation) {
                      triggerFocusStation(t.nearestStation.id);
                    } else {
                      setLiveRoomModalOpen(true);
                    }
                  }}
                  className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-[10.5px] font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-1"
                  title={t.headline}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: getFriendColor(idx) }}
                  />
                  <span>{t.mapLabel}</span>
                </button>
              ))}
            </div>
          )}

          <MetroMap
            stations={stations}
            edges={edges}
            friends={friends}
            destinationId={destinationId}
            activeProgressivePlan={activeProgressivePlan}
            focusedFriendIndex={focusedFriendIndex}
            clickMode={clickMode}
            includeUnderConstruction={includeUnderConstruction}
            darkMode={darkMode}
            focusTarget={focusTarget}
            fitTrigger={fitTrigger}
            liveTelemetries={liveTelemetries}
            mobileScheduleSlot={renderSchedulePicker(true)}
            onSubOverlayChange={(open, dismiss) => {
              mapOverlayDismissRef.current = dismiss;
              setMapOverlayOpen(open);
            }}
            onChangeClickMode={setClickMode}
            onAddMemberAtStation={handleAddMemberAtStation}
            onAssignFriendOrigin={handleAssignFriendOrigin}
            onSetDestination={handleSetDestination}
            onToggleUnderConstruction={handleToggleUnderConstruction}
          />
        </main>

        {/* MOBILE FULL-SCREEN OVERLAY (Starts from TOP for Members, Destination, AND Plan) */}
        {mobilePanelOpen && (
          <section className="lg:hidden fixed inset-0 z-50 bg-white dark:bg-slate-950 flex flex-col overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePanelOpen(false)}
                  className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
                  aria-label="Back to map"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  {mobileTab === 'members'
                    ? `Members (${friends.length})`
                    : mobileTab === 'destination'
                    ? 'Choose Destination'
                    : 'Join En-Route Plan'}
                </span>
              </div>

              {mobileTab === 'plan' ? (
                <button
                  type="button"
                  onClick={() => setMobilePanelOpen(false)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-sm"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>View Map</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMobilePanelOpen(false)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-bold shrink-0"
                >
                  Done
                </button>
              )}
            </div>

            {errorMessage && (
              <div className="mx-3.5 mt-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 rounded-xl px-3 py-2 text-xs font-semibold flex items-start justify-between gap-2 shrink-0">
                <span className="leading-snug">{errorMessage}</span>
                <button type="button" onClick={() => setErrorMessage(null)}>
                  <X className="w-4 h-4 shrink-0 text-red-500" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 pb-10 space-y-3">
              {mobileTab === 'members' && (
                <FriendInputList
                  friends={friends}
                  stations={stations}
                  onChange={handleFriendsChange}
                  pickingFriendIndex={clickMode.type === 'pick_origin' ? clickMode.friendIndex : null}
                  onPickFromMap={(index) => {
                    setClickMode(
                      clickMode.type === 'pick_origin' && clickMode.friendIndex === index
                        ? { type: 'inspect' }
                        : { type: 'pick_origin', friendIndex: index }
                    );
                    setMobilePanelOpen(false);
                  }}
                  onFocusStation={(id) => {
                    triggerFocusStation(id);
                    setMobilePanelOpen(false);
                  }}
                  draftTrigger={memberDraft}
                  destinationId={destinationId}
                  inlineStationPicker
                  currentUser={currentUser}
                  savedMembers={savedMembers}
                  onMemberSaved={handleSaveSingleMember}
                  onDeleteSavedMember={handleDeleteSavedMember}
                  onOpenAuth={() => {
                    setMobilePanelOpen(false);
                    setAuthModalOpen(true);
                  }}
                  onPickNewMemberStationOnMap={(draftName) => {
                    setMemberDraft((prev) => ({
                      open: true,
                      name: draftName,
                      stationId: '',
                      seq: (prev?.seq || 0) + 1,
                    }));
                    setClickMode({ type: 'add_member' });
                    setMobilePanelOpen(false);
                  }}
                  onDraftCancel={() => setMemberDraft(null)}
                />
              )}

              {mobileTab === 'destination' && (
                <DestinationSelect
                  stations={stations}
                  value={destinationId}
                  onChange={(stationId) => {
                    const saved = handleDestinationChange(stationId);
                    if (saved) {
                      if (activeRoom) {
                        void api.updateLiveRoomSettings(activeRoom.room_code, { destination_station_id: stationId });
                      }
                      setMobilePanelOpen(false);
                    }
                  }}
                  isPickingOnMap={clickMode.type === 'set_destination'}
                  onPickFromMap={() => {
                    setClickMode(
                      clickMode.type === 'set_destination'
                        ? { type: 'inspect' }
                        : { type: 'set_destination' }
                    );
                    setMobilePanelOpen(false);
                  }}
                  onFocusStation={triggerFocusStation}
                  friends={friends}
                  includeUnderConstruction={includeUnderConstruction}
                  timeMode={timeMode}
                  departTime={startTime}
                  targetArrivalTime={targetArrivalTime}
                  onChangeSchedule={handleScheduleChange}
                  inlinePicker
                />
              )}

              {mobileTab === 'plan' && (
                !isReadyForRoutes ? (
                  <div className="bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-4 space-y-3 text-xs text-slate-600 dark:text-slate-300">
                    <div className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                      Complete setup to calculate Join En-Route plan:
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMobileTab('members')}
                        className="py-2.5 px-3 bg-indigo-600 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
                      >
                        <Users className="w-4 h-4" />
                        Members ({validMemberCount}/2)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileTab('destination')}
                        className="py-2.5 px-3 bg-emerald-600 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
                      >
                        <Flag className="w-4 h-4" />
                        {destinationId ? 'Change Dest' : 'Pick Dest'}
                      </button>
                    </div>
                    {validMemberCount >= 2 && !destinationId && (
                      <DestinationSuggestPanel
                        friends={friends}
                        stations={stations}
                        selectedDestinationId={destinationId}
                        includeUnderConstruction={includeUnderConstruction}
                        onSelectDestination={(id) => {
                          handleDestinationChange(id);
                          setMobileTab('plan');
                        }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setMobilePanelOpen(false)}
                      className="w-full py-2 px-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      Back to Map
                    </button>
                  </div>
                ) : (
                  <ProgressivePlanPanel
                    plans={progressivePlans}
                    selectedPlanIndex={selectedPlanIndex}
                    onSelectPlan={(idx) => {
                      setSelectedPlanIndex(idx);
                      setFocusedFriendIndex(null);
                      setFitTrigger((n) => n + 1);
                    }}
                    focusedFriendIndex={focusedFriendIndex}
                    onFocusFriend={(idx) => {
                      setFocusedFriendIndex(idx);
                      if (idx !== null) {
                        setMobilePanelOpen(false);
                      }
                    }}
                    onFocusStation={(id) => {
                      triggerFocusStation(id);
                      setMobilePanelOpen(false);
                    }}
                    onViewMap={() => setMobilePanelOpen(false)}
                    edges={edges}
                    friends={friends}
                    includeUnderConstruction={includeUnderConstruction}
                    activeRoomCode={activeRoom?.room_code || null}
                    onOpenLiveRoom={() => {
                      setMobilePanelOpen(false);
                      setLiveRoomModalOpen(true);
                    }}
                    startTime={effectiveStartTime}
                    timeMode={timeMode}
                    targetArrivalTime={targetArrivalTime}
                    isLoading={isPlanningProgressive}
                  />
                )
              )}
            </div>
          </section>
        )}

        {/* MOBILE-FIRST BOTTOM MENU DOCK (Closed by default to show full map; buttons open each full-screen view) */}
        <section className="lg:hidden shrink-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-[0_-8px_30px_rgba(15,23,42,0.12)] z-30 flex flex-col">
          <nav
            aria-label="Bottom actions"
            className="flex items-center gap-1.5 px-2.5 py-2 bg-white dark:bg-slate-900 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <button
              type="button"
              onClick={() => toggleMobileTab('members')}
              className={`shrink-0 py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all border whitespace-nowrap ${
                mobilePanelOpen && mobileTab === 'members'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Members</span>
              {friends.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                    mobilePanelOpen && mobileTab === 'members'
                      ? 'bg-white/20 text-white'
                      : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  {friends.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => toggleMobileTab('destination')}
              className={`flex-1 min-w-0 py-2 px-2 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all border ${
                mobilePanelOpen && mobileTab === 'destination'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : destinationId
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Flag className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {destinationId ? destinationName : 'Destination'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleMobileTab('plan')}
              className={`shrink-0 py-2 px-3 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all border whitespace-nowrap ${
                mobilePanelOpen && mobileTab === 'plan'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500 shadow-sm'
                  : isReadyForRoutes
                  ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Route className="w-4 h-4 shrink-0" />
              <span>Plan</span>
              {isReadyForRoutes && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    mobilePanelOpen && mobileTab === 'plan'
                      ? 'bg-emerald-400'
                      : 'bg-emerald-500'
                  }`}
                />
              )}
            </button>
          </nav>
        </section>
        {/* Auth Login / Register Modal */}
        {authModalOpen && (
          <AuthModal
            stations={stations}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            canInstall={!isStandalone}
            onInstallClick={handleInstallClick}
            onSuccess={handleAuthSuccess}
            onClose={() => setAuthModalOpen(false)}
          />
        )}

        {/* User Profile Modal (Personal Details + Previous Searches) */}
        {profileModalOpen && currentUser && (
          <ProfileModal
            user={currentUser}
            stations={stations}
            searchHistory={searchHistory}
            onUpdateUser={(updated) => {
              setCurrentUser(updated);
              setMapNotice({ message: 'Personal details saved' });
            }}
            onLoadHistoryItem={handleLoadHistoryItem}
            onDeleteHistoryItem={handleDeleteHistoryItem}
            onClearHistory={handleClearHistory}
            onLogout={handleLogout}
            onClose={() => setProfileModalOpen(false)}
          />
        )}

        {/* Live Meetup Room Collaboration Modal */}
        {liveRoomModalOpen && (
          <LiveRoomModal
            stations={stations}
            room={activeRoom}
            liveTelemetries={liveTelemetries}
            gpsTrackingEnabled={gpsTrackingEnabled}
            onToggleGpsTracking={(enabled) => {
              setGpsTrackingEnabled(enabled);
              if (enabled) {
                lastGpsSentRef.current = null;
              }
            }}
            currentFriends={friends}
            destinationId={destinationId}
            startTime={effectiveStartTime}
            timeMode={timeMode}
            targetArrivalTime={targetArrivalTime}
            includeUnderConstruction={includeUnderConstruction}
            currentUser={currentUser}
            onRoomConnected={(updated) => {
              setActiveRoom(updated);
              applyRoomStateToPlanner(updated, false);
            }}
            onSyncRoomToPlanner={(roomState) => {
              applyRoomStateToPlanner(roomState, true);
              setMobileTab('plan');
              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                setMobilePanelOpen(true);
              }
            }}
            onViewLiveMap={() => {
              setLiveRoomModalOpen(false);
              setMobilePanelOpen(false);
              setFitTrigger((n) => n + 1);
            }}
            onLeaveRoom={() => {
              lastGpsSentRef.current = null;
              lastRoomPlanKeyRef.current = '';
              setActiveRoom(null);
              setLiveRoomModalOpen(false);
              setMapNotice({ message: 'Disconnected from Live Room' });
            }}
            onClose={() => setLiveRoomModalOpen(false)}
          />
        )}

        {/* iOS Safari Add-to-Home-Screen Helper Modal */}
        {iosInstallModal}
      </div>
    </div>
  );
}

export default App;
