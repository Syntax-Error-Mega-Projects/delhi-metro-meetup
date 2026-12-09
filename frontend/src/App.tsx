import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Station,
  TrackSegment,
  MeetupOption,
  MeetupBreakdownResponse,
  ProgressivePlan,
  PlanningMode,
  FriendInput,
  MapClickMode,
} from './types';
import * as api from './services/api';
import { FriendInputList, MemberDraft } from './components/FriendInputList';
import { DestinationSelect } from './components/DestinationSelect';
import { MeetupCard } from './components/MeetupCard';
import { MeetupDetailPanel } from './components/MeetupDetailPanel';
import { ProgressivePlanPanel } from './components/ProgressivePlanPanel';
import { MetroMap } from './components/MetroMap';
import { getFriendColor } from './constants/lines';
import { getDefaultStartTime } from './utils/time';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Flag,
  GitMerge,
  Loader2,
  MapPin,
  Route,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Users,
  X,
} from 'lucide-react';

type MobileSheetTab = 'members' | 'destination' | 'plan';
type MobileSheetSnap = 'closed' | 'peek' | 'full';

function App() {
  const [stations, setStations] = useState<Station[]>([]);
  const [edges, setEdges] = useState<TrackSegment[]>([]);
  const [loading, setLoading] = useState(true);

  // Form State (Starts empty — no preloaded names or routes)
  const [friends, setFriends] = useState<FriendInput[]>([]);
  const [destinationId, setDestinationId] = useState<string>('');
  const [startTime, setStartTime] = useState<string>(() => getDefaultStartTime());
  const [includeUnderConstruction, setIncludeUnderConstruction] = useState<boolean>(false);
  const [planningMode, setPlanningMode] = useState<PlanningMode>('progressive');

  // Responsive Shell State (Bottom menu closed by default on mobile to show full map)
  const [desktopGroupOpen, setDesktopGroupOpen] = useState<boolean>(true);
  const [mobileTab, setMobileTab] = useState<MobileSheetTab>('members');
  const [mobileSnap, setMobileSnap] = useState<MobileSheetSnap>('closed');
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

  // Progressive Plan State
  const [progressivePlans, setProgressivePlans] = useState<ProgressivePlan[]>([]);
  const [selectedPlanIndex, setSelectedPlanIndex] = useState<number>(0);
  const [isPlanningProgressive, setIsPlanningProgressive] = useState(false);

  // Single Common Hub State
  const [options, setOptions] = useState<MeetupOption[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedOption, setSelectedOption] = useState<MeetupOption | null>(null);
  const [breakdown, setBreakdown] = useState<MeetupBreakdownResponse | null>(null);
  const [isFetchingBreakdown, setIsFetchingBreakdown] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [focusedFriendIndex, setFocusedFriendIndex] = useState<number | null>(null);

  const requestSeqRef = useRef(0);

  const stationNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of stations) m.set(s.id, s.name);
    return m;
  }, [stations]);

  const runPlanner = useCallback(
    async (
      targetFriends: FriendInput[],
      targetDestId: string,
      includeUC: boolean,
      mode: PlanningMode,
      shouldFitMap: boolean
    ) => {
      const seq = ++requestSeqRef.current;
      setErrorMessage(null);
      setFocusedFriendIndex(null);

      if (mode === 'progressive') {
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
        } catch (err: any) {
          if (seq !== requestSeqRef.current) return;
          console.error('Progressive planning failed:', err);
          setErrorMessage(
            err.message || 'Could not plan progressive route. Ensure at least 2 valid members are selected.'
          );
        } finally {
          if (seq === requestSeqRef.current) {
            setIsPlanningProgressive(false);
          }
        }
        return;
      }

      setIsAnalyzing(true);
      try {
        const results = await api.analyzeMeetup({
          friends: targetFriends,
          destination_station_id: targetDestId,
          include_under_construction: includeUC ? true : null,
        });
        if (seq !== requestSeqRef.current) return;

        setOptions(results);

        if (results.length > 0) {
          const topOpt = results[0];
          setSelectedOption(topOpt);
          setIsFetchingBreakdown(true);
          const bd = await api.fetchMeetupBreakdown({
            friends: targetFriends,
            destination_station_id: targetDestId,
            selected_meetup_station_id: topOpt.meetup_station_id,
            include_under_construction: includeUC ? true : null,
          });
          if (seq !== requestSeqRef.current) return;
          setBreakdown(bd);
        } else {
          setSelectedOption(null);
          setBreakdown(null);
        }

        if (shouldFitMap) {
          setFitTrigger((n) => n + 1);
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        console.error('Analyze failed:', err);
        setErrorMessage(
          err.message || 'Analysis failed. Please ensure at least 2 members have valid stations.'
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setIsAnalyzing(false);
          setIsFetchingBreakdown(false);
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
      mode: PlanningMode,
      shouldFit = false
    ) => {
      if (
        nextFriends.length >= 2 &&
        nextDestId &&
        nextFriends.every((f) => Boolean(f.origin_station_id) && f.origin_station_id !== nextDestId)
      ) {
        runPlanner(nextFriends, nextDestId, nextUC, mode, shouldFit);
      } else {
        setProgressivePlans([]);
        setOptions([]);
        setSelectedOption(null);
        setBreakdown(null);
      }
    },
    [runPlanner]
  );

  useEffect(() => {
    async function init() {
      try {
        const [s, e] = await Promise.all([api.fetchStations(), api.fetchEdges()]);
        setStations(s);
        setEdges(e);
      } catch (err) {
        console.error('Failed to init:', err);
        setErrorMessage('Could not load metro network from API. Please verify backend is running.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleModeSwitch = (nextMode: PlanningMode) => {
    if (nextMode === planningMode) return;
    setPlanningMode(nextMode);
    syncRoutesIfReady(friends, destinationId, includeUnderConstruction, nextMode, true);
  };

  const toggleMobileTab = (tab: MobileSheetTab) => {
    if (mobileSnap === 'closed') {
      setMobileTab(tab);
      setMobileSnap('peek');
    } else if (mobileTab === tab) {
      setMobileSnap('closed');
    } else {
      setMobileTab(tab);
    }
  };

  const handleSelectOption = async (option: MeetupOption) => {
    const seq = ++requestSeqRef.current;
    setErrorMessage(null);
    setPlanningMode('single_hub');
    setSelectedOption(option);
    setFocusedFriendIndex(null);
    setIsFetchingBreakdown(true);
    try {
      const data = await api.fetchMeetupBreakdown({
        friends,
        destination_station_id: destinationId,
        selected_meetup_station_id: option.meetup_station_id,
        include_under_construction: includeUnderConstruction ? true : null,
      });
      if (seq !== requestSeqRef.current) return;
      setBreakdown(data);
      setFitTrigger((n) => n + 1);
    } catch (err: any) {
      if (seq !== requestSeqRef.current) return;
      console.error('Breakdown failed:', err);
      setErrorMessage(err.message || 'Failed to compute route breakdown.');
    } finally {
      if (seq === requestSeqRef.current) {
        setIsFetchingBreakdown(false);
      }
    }
  };

  const handleInspectMeetupAtStation = async (station: Station) => {
    const validFriends = friends.filter((f) => Boolean(f.origin_station_id));
    if (validFriends.length < 2 || !destinationId) {
      setErrorMessage('Add at least 2 members and select a destination first.');
      return;
    }
    const syntheticOption: MeetupOption = {
      meetup_station_id: station.id,
      meetup_station_name: station.name,
      is_interchange: station.is_interchange,
      lines: station.line.split('/').map((l) => l.trim()),
      total_group_travel_time_min: 0,
      max_travel_time_min: 0,
      min_travel_time_min: 0,
      wait_time_spread_min: 0,
      score: 0,
    };
    await handleSelectOption(syntheticOption);
    setMobileTab('plan');
    setMobileSnap('peek');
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
      syncRoutesIfReady(updated, destinationId, nextUC, planningMode, false);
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
      setMobileSnap('full');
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
    syncRoutesIfReady(updated, destinationId, nextUC, planningMode, false);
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
    syncRoutesIfReady(friends, station.id, nextUC, planningMode, false);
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
    syncRoutesIfReady(updated, destinationId, nextUC, planningMode, false);
  };

  const handleDestinationChange = (stationId: string): boolean => {
    if (!stationId) {
      setDestinationId('');
      setErrorMessage(null);
      syncRoutesIfReady(friends, '', includeUnderConstruction, planningMode, false);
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
    syncRoutesIfReady(friends, stationId, nextUC, planningMode, false);
    return true;
  };

  const handleToggleUnderConstruction = () => {
    const nextUC = !includeUnderConstruction;
    setIncludeUnderConstruction(nextUC);
    syncRoutesIfReady(friends, destinationId, nextUC, planningMode, false);
  };

  const activeProgressivePlan =
    planningMode === 'progressive' && progressivePlans.length > 0
      ? progressivePlans[Math.min(selectedPlanIndex, progressivePlans.length - 1)]
      : null;

  const validMemberCount = friends.filter((f) => Boolean(f.origin_station_id)).length;
  const isReadyForRoutes = validMemberCount >= 2 && Boolean(destinationId);

  const destinationName = stationNameById.get(destinationId) || 'No destination';

  if (loading) {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center gap-3 text-indigo-600 bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin" />
        <p className="text-sm font-semibold text-slate-600">
          Loading Delhi-NCR Metro map...
        </p>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 h-[100dvh] w-full bg-slate-50 flex flex-col overflow-hidden overscroll-none">
      {/* Compact Top App Header */}
      <header className="h-12 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg sm:text-xl shrink-0">🚇</span>
          <div className="min-w-0">
            <h1 className="text-[13px] sm:text-base font-extrabold text-slate-900 leading-tight whitespace-nowrap">
              <span className="sm:hidden">Metro Meetup</span>
              <span className="hidden sm:inline">Delhi-NCR Metro Meetup</span>
            </h1>
            <p className="text-[10px] text-slate-500 hidden md:block">
              {stations.length} stations • En-route zero-U-turn convergence planner
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Real Clock Departure Picker */}
          <label
            className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
            title="Reference departure time"
          >
            <Clock className="w-3 h-3 text-indigo-600 shrink-0" />
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="bg-transparent text-[11px] font-bold text-slate-800 focus:outline-none w-[74px]"
            />
          </label>

          <button
            type="button"
            onClick={() => setFitTrigger((n) => n + 1)}
            className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
            title="Fit active group and routes on map"
          >
            <Compass className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit Map</span>
          </button>
        </div>
      </header>

      {/* Main Content Shell */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row relative">
        {/* DESKTOP LEFT SIDEBAR (hidden on mobile; mobile uses Bottom Sheet below) */}
        <aside className="hidden lg:flex lg:w-[410px] xl:w-[440px] shrink-0 bg-white border-r border-slate-200 flex-col min-h-0 z-20">
          {/* Compact Group Summary / Collapsible Editor */}
          <div className="border-b border-slate-200 bg-slate-50/70 p-3 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                {friends.length === 0 ? (
                  <span className="text-[11px] font-semibold text-slate-500">
                    Tap any station on the map to add members
                  </span>
                ) : (
                  friends.map((f, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => f.origin_station_id && triggerFocusStation(f.origin_station_id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:border-indigo-300"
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
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800"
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
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-[11px] font-bold text-slate-700 flex items-center gap-1 shrink-0"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {desktopGroupOpen ? 'Done' : 'Edit'}
              </button>
            </div>

            {desktopGroupOpen && (
              <div className="pt-2 border-t border-slate-200 space-y-3 max-h-[42vh] overflow-y-auto pr-1">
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
                  onChange={handleDestinationChange}
                  isPickingOnMap={clickMode.type === 'set_destination'}
                  onPickFromMap={() =>
                    setClickMode(
                      clickMode.type === 'set_destination'
                        ? { type: 'inspect' }
                        : { type: 'set_destination' }
                    )
                  }
                  onFocusStation={triggerFocusStation}
                />
              </div>
            )}

            {/* Strategy Switcher */}
            <div className="bg-slate-200/70 p-1 rounded-xl grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => handleModeSwitch('progressive')}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                  planningMode === 'progressive'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitMerge className="w-3.5 h-3.5" />
                Join En-Route
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('single_hub')}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                  planningMode === 'single_hub'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                Single Hub
              </button>
            </div>
          </div>

          {/* Desktop Scrollable Results Area (Always Visible Above the Fold!) */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {errorMessage && (
              <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-2.5 text-xs font-semibold flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
                <button type="button" onClick={() => setErrorMessage(null)}>
                  <X className="w-4 h-4 text-red-500" />
                </button>
              </div>
            )}

            {!isReadyForRoutes ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-4 space-y-2.5 text-xs text-slate-600">
                <div className="font-bold text-slate-800">How to plan your group route:</div>
                <div className="flex items-center gap-2">
                  <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${validMemberCount >= 2 ? 'bg-emerald-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
                    1
                  </span>
                  <span>
                    Tap any stations on the map to add <strong>2+ members</strong> ({validMemberCount}/2 added)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${destinationId ? 'bg-emerald-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
                    2
                  </span>
                  <span>
                    Pick a <strong>Destination</strong> ({destinationId ? destinationName : 'not selected'})
                  </span>
                </div>
              </div>
            ) : planningMode === 'progressive' ? (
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
                startTime={startTime}
                isLoading={isPlanningProgressive}
              />
            ) : (
              <div className="space-y-3">
                {(selectedOption || isFetchingBreakdown || isAnalyzing) && (
                  <MeetupDetailPanel
                    breakdown={breakdown}
                    isLoading={isFetchingBreakdown || isAnalyzing}
                    focusedFriendIndex={focusedFriendIndex}
                    onFocusFriend={setFocusedFriendIndex}
                    onFocusStation={triggerFocusStation}
                  />
                )}
                {options.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-indigo-600" />
                      Ranked Hubs ({options.length})
                    </div>
                    {options.map((opt, i) => (
                      <MeetupCard
                        key={opt.meetup_station_id}
                        option={opt}
                        rank={i + 1}
                        isSelected={selectedOption?.meetup_station_id === opt.meetup_station_id}
                        onSelect={handleSelectOption}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* INTERACTIVE MAP VIEWPORT (Full screen behind bottom sheet on mobile, right canvas on desktop) */}
        <main className="flex-1 min-h-0 relative w-full h-full">
          {/* Floating Map Action Toast with Undo */}
          {mapNotice && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md bg-slate-900/95 backdrop-blur text-white px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 shadow-xl">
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
                      syncRoutesIfReady(prev, destinationId, includeUnderConstruction, planningMode, false);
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

          {/* Mobile inline error banner above map */}
          {errorMessage && (
            <div className="lg:hidden absolute top-12 left-3 right-3 z-30 bg-red-600 text-white px-3 py-2 rounded-xl text-xs font-semibold flex items-start justify-between gap-2 shadow-lg">
              <span className="leading-snug">{errorMessage}</span>
              <button type="button" onClick={() => setErrorMessage(null)}>
                <X className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}

          <MetroMap
            stations={stations}
            edges={edges}
            friends={friends}
            destinationId={destinationId}
            options={options}
            selectedOption={selectedOption}
            breakdown={planningMode === 'single_hub' ? breakdown : null}
            activeProgressivePlan={activeProgressivePlan}
            focusedFriendIndex={focusedFriendIndex}
            clickMode={clickMode}
            includeUnderConstruction={includeUnderConstruction}
            focusTarget={focusTarget}
            fitTrigger={fitTrigger}
            onChangeClickMode={setClickMode}
            onAddMemberAtStation={handleAddMemberAtStation}
            onAssignFriendOrigin={handleAssignFriendOrigin}
            onSetDestination={handleSetDestination}
            onSelectMeetupOption={handleSelectOption}
            onInspectMeetupAtStation={handleInspectMeetupAtStation}
            onToggleUnderConstruction={handleToggleUnderConstruction}
          />
        </main>

        {/* MOBILE FULL-SCREEN OVERLAY (Starts from TOP for Members & Destination so nothing hides behind keyboard) */}
        {mobileSnap !== 'closed' && (mobileTab === 'members' || mobileTab === 'destination') && (
          <section className="lg:hidden fixed inset-0 z-50 bg-white flex flex-col overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileSnap('closed')}
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0"
                  aria-label="Back to map"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-extrabold text-slate-900">
                  {mobileTab === 'members'
                    ? `Members (${friends.length})`
                    : 'Choose Destination'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMobileSnap('closed')}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0"
              >
                Done
              </button>
            </div>

            {errorMessage && (
              <div className="mx-3.5 mt-2.5 bg-red-50 border border-red-200 text-red-800 rounded-xl px-3 py-2 text-xs font-semibold flex items-start justify-between gap-2 shrink-0">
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
                    setMobileSnap('closed');
                  }}
                  onFocusStation={(id) => {
                    triggerFocusStation(id);
                    setMobileSnap('closed');
                  }}
                  draftTrigger={memberDraft}
                  destinationId={destinationId}
                  inlineStationPicker
                  onPickNewMemberStationOnMap={(draftName) => {
                    setMemberDraft((prev) => ({
                      open: true,
                      name: draftName,
                      stationId: '',
                      seq: (prev?.seq || 0) + 1,
                    }));
                    setClickMode({ type: 'add_member' });
                    setMobileSnap('closed');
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
                      setMobileSnap('closed');
                    }
                  }}
                  isPickingOnMap={clickMode.type === 'set_destination'}
                  onPickFromMap={() => {
                    setClickMode(
                      clickMode.type === 'set_destination'
                        ? { type: 'inspect' }
                        : { type: 'set_destination' }
                    );
                    setMobileSnap('closed');
                  }}
                  onFocusStation={triggerFocusStation}
                  inlinePicker
                />
              )}
            </div>
          </section>
        )}

        {/* MOBILE-FIRST BOTTOM MENU (Closed by default to show full map; buttons open each panel) */}
        <section className="lg:hidden shrink-0 bg-white border-t border-slate-200 shadow-[0_-8px_30px_rgba(15,23,42,0.12)] z-30 flex flex-col">
          {/* Expandable Plan Bottom Drawer (Keeps Route Map visible above) */}
          {mobileSnap !== 'closed' && mobileTab === 'plan' && (
            <div
              className={`flex flex-col border-b border-slate-200 transition-all duration-200 ${
                mobileSnap === 'full' ? 'h-[66dvh]' : 'h-[45dvh]'
              }`}
            >
              {/* Drawer Header */}
              <div className="px-3 py-2 border-b border-slate-100 flex items-start justify-between gap-2 shrink-0 bg-slate-50/70">
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wider block">
                    Meetup Plan
                  </span>
                  {activeProgressivePlan && (
                    <span className="text-xs font-bold text-emerald-700 leading-snug block">
                      {activeProgressivePlan.plan_title}
                    </span>
                  )}
                  {planningMode === 'single_hub' && selectedOption && (
                    <span className="text-xs font-bold text-indigo-700 leading-snug block">
                      Via {selectedOption.meetup_station_name}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileSnap((s) => (s === 'peek' ? 'full' : 'peek'))}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-600 flex items-center gap-0.5"
                    aria-label="Toggle drawer height"
                  >
                    {mobileSnap === 'peek' ? (
                      <>
                        Expand <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        Compact <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileSnap('closed')}
                    className="p-1 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800"
                    aria-label="Close bottom menu"
                    title="Close to view full map"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Plan Body */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-3">
                {/* Strategy Switcher inside Plan Panel */}
                <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('progressive')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                      planningMode === 'progressive'
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    Join En-Route
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('single_hub')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                      planningMode === 'single_hub'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    Single Hub ({options.length})
                  </button>
                </div>

                {!isReadyForRoutes ? (
                  <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-3.5 space-y-2.5 text-xs text-slate-600">
                    <div className="font-bold text-slate-800">
                      Complete setup to compute meetup routes:
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileTab('members');
                          setMobileSnap('full');
                        }}
                        className="py-2 px-2.5 bg-indigo-600 text-white font-bold rounded-xl text-[11px] flex items-center justify-center gap-1"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Members ({validMemberCount}/2)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileTab('destination');
                          setMobileSnap('full');
                        }}
                        className="py-2 px-2.5 bg-emerald-600 text-white font-bold rounded-xl text-[11px] flex items-center justify-center gap-1"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {destinationId ? 'Change Dest' : 'Pick Dest'}
                      </button>
                    </div>
                  </div>
                ) : planningMode === 'progressive' ? (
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
                    onFocusStation={(id) => {
                      triggerFocusStation(id);
                      setMobileSnap('peek');
                    }}
                    startTime={startTime}
                    isLoading={isPlanningProgressive}
                  />
                ) : (
                  <div className="space-y-3">
                    {(selectedOption || isFetchingBreakdown || isAnalyzing) && (
                      <MeetupDetailPanel
                        breakdown={breakdown}
                        isLoading={isFetchingBreakdown || isAnalyzing}
                        focusedFriendIndex={focusedFriendIndex}
                        onFocusFriend={setFocusedFriendIndex}
                        onFocusStation={triggerFocusStation}
                      />
                    )}
                    {options.map((opt, i) => (
                      <MeetupCard
                        key={opt.meetup_station_id}
                        option={opt}
                        rank={i + 1}
                        isSelected={selectedOption?.meetup_station_id === opt.meetup_station_id}
                        onSelect={handleSelectOption}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Always-Visible Compact Bottom Dock Bar */}
          <nav
            aria-label="Bottom actions"
            className="flex items-center gap-1.5 px-2.5 py-2 bg-white pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <button
              type="button"
              onClick={() => toggleMobileTab('members')}
              className={`shrink-0 py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all border whitespace-nowrap ${
                mobileSnap !== 'closed' && mobileTab === 'members'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Members</span>
              {friends.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                    mobileSnap !== 'closed' && mobileTab === 'members'
                      ? 'bg-white/20 text-white'
                      : 'bg-indigo-100 text-indigo-700'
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
                mobileSnap !== 'closed' && mobileTab === 'destination'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : destinationId
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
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
                mobileSnap !== 'closed' && mobileTab === 'plan'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : isReadyForRoutes
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Route className="w-4 h-4 shrink-0" />
              <span className="truncate">Plan</span>
              {isReadyForRoutes && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    mobileSnap !== 'closed' && mobileTab === 'plan'
                      ? 'bg-emerald-400'
                      : 'bg-emerald-500'
                  }`}
                />
              )}
            </button>
          </nav>
        </section>
      </div>
    </div>
  );
}

export default App;
