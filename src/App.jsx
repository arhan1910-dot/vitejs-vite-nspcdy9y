import React, { useState, useEffect, useRef, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
} from 'firebase/firestore';
import {
  Plane,
  Luggage,
  ShieldCheck,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Clock,
  Lock,
  Download,
  BarChart3,
  Trash2,
  FlaskConical,
  X,
  Check,
  Info,
  CreditCard,
  AlertCircle,
  Receipt,
  Armchair,
  Users,
  TrendingUp,
  RotateCcw,
  Brain,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';

// ============================================================================
// FIREBASE INITIALIZATION
// ============================================================================
const LOCAL_STORAGE_KEY = 'skyroute_drip_pricing_responses_v1';
const appId =
  typeof __app_id !== 'undefined' && __app_id ? __app_id : 'flight-pricing-test';

const USER_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAAQoHnf4xAlp49771W2jhHQhCZYq1i3T4',
  authDomain: 'flight-pricing-test.firebaseapp.com',
  projectId: 'flight-pricing-test',
  storageBucket: 'flight-pricing-test.firebasestorage.app',
  messagingSenderId: '753926710088',
  appId: '1:753926710088:web:7dd131d5dde77a41f0897d',
  measurementId: 'G-D3CLYBRXCS',
};

let firebaseApp = null;
let auth = null;
let db = null;

try {
  firebaseApp = initializeApp(USER_FIREBASE_CONFIG);
  auth = getAuth(firebaseApp);
  db = getFirestore(firebaseApp);
} catch (err) {
  console.warn('Firebase initialization error; using local fallback:', err);
}

const loadLocalResponses = () => {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveLocalResponses = (rows) => {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(rows));
  } catch (err) {
    console.warn('Unable to persist responses locally:', err);
  }
};

// ============================================================================
// EXPERIMENTAL DESIGN CONSTANTS (3 BASE-FARE VS. 3 UPFRONT ALL-IN SPLIT)
// ============================================================================
const BASE_ALL_IN_PRICE = 387.42;
const DRIP_BASE_FARE = 318.67;
const PAID_SEAT_FEE = 18.5;

const TREATMENTS = {
  control: {
    id: 'control',
    label: 'Transparent Control ($0.00)',
    shortLabel: 'Control ($0)',
    penaltyUsd: 0.0,
    isDripped: false,
    targetBase: 387.42,
    bagFee: 0.0,
    protectionFee: 0.0,
    taxesFee: 0.0,
    targetTotal: 387.42,
    competitorTotal: 387.42,
  },
  drip_0: {
    id: 'drip_0',
    label: 'Drip: Equal Price (+$0.00)',
    shortLabel: 'Drip +$0',
    penaltyUsd: 0.0,
    isDripped: true,
    targetBase: DRIP_BASE_FARE,
    bagFee: 24.5,
    protectionFee: 21.85,
    taxesFee: 22.4,
    targetTotal: 387.42,
    competitorTotal: 387.42,
  },
  drip_25: {
    id: 'drip_25',
    label: 'Drip: Small Penalty (+$25.00)',
    shortLabel: 'Drip +$25',
    penaltyUsd: 25.0,
    isDripped: true,
    targetBase: DRIP_BASE_FARE,
    bagFee: 34.5,
    protectionFee: 29.85,
    taxesFee: 29.4,
    targetTotal: 412.42,
    competitorTotal: 387.42,
  },
  drip_45: {
    id: 'drip_45',
    label: 'Drip: Large Penalty (+$45.00)',
    shortLabel: 'Drip +$45',
    penaltyUsd: 45.0,
    isDripped: true,
    targetBase: DRIP_BASE_FARE,
    bagFee: 42.5,
    protectionFee: 36.85,
    taxesFee: 34.4,
    targetTotal: 432.42,
    competitorTotal: 387.42,
  },
};

const TREATMENT_KEYS = ['control', 'drip_0', 'drip_25', 'drip_45'];
const RESEARCHER_PIN = '2026';

const ROUTE_INFO = {
  route: 'New York (JFK) ↔ Miami (MIA)',
  shortRoute: 'JFK ↔ MIA',
  tripType: 'Round-Trip',
  dates: 'May 14 – May 18',
};

// Seat Map Configuration (Rows 10-18, Columns A-F, realistic occupied seats)
const SEAT_ROWS = [10, 11, 12, 13, 14, 15, 16, 17, 18];
const SEAT_COLS_LEFT = ['A', 'B', 'C'];
const SEAT_COLS_RIGHT = ['D', 'E', 'F'];
const OCCUPIED_SEATS = new Set([
  '10A', '10B', '10F',
  '11C', '11D', '11E',
  '12A', '12E', '12F',
  '13B', '13C', '13D',
  '14A', '14F',
  '15B', '15D', '15E',
  '16A', '16C',
  '17D', '17F',
  '18B', '18C', '18E',
]);

// Helpers
const formatMoney = (num) => `$${Number(num).toFixed(2)}`;

const generateParticipantId = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `SR-${suffix}`;
};

const pickRandomTreatment = () =>
  TREATMENT_KEYS[Math.floor(Math.random() * TREATMENT_KEYS.length)];

const shuffleArray = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const buildFlightList = (treatmentKey) => {
  const t = TREATMENTS[treatmentKey];
  const isControl = treatmentKey === 'control';

  const targetFlight = {
    id: 'target',
    choiceType: 'target',
    airline: 'Meridian Air',
    flightNumber: 'MA 412',
    duration: '3h 25m Nonstop',
    outbound: '08:15 AM – 11:40 AM',
    returnTime: '04:30 PM – 07:55 PM',
    baseFare: isControl ? 387.42 : t.targetBase,
    bagFee: isControl ? 0.0 : t.bagFee,
    protectionFee: isControl ? 0.0 : t.protectionFee,
    taxesFee: isControl ? 0.0 : t.taxesFee,
    displayPrice: isControl ? 387.42 : t.targetBase,
    mandatoryTotal: t.targetTotal,
    isDrippedFlight: !isControl,
    pricingType: isControl ? 'upfront' : 'drip',
  };

  const transparentFlight = {
    id: 'transparent',
    choiceType: 'transparent',
    airline: 'Meridian Air',
    flightNumber: 'MA 412',
    duration: '3h 25m Nonstop',
    outbound: '08:15 AM – 11:40 AM',
    returnTime: '04:30 PM – 07:55 PM',
    baseFare: 387.42,
    bagFee: 0.0,
    protectionFee: 0.0,
    taxesFee: 0.0,
    displayPrice: 387.42,
    mandatoryTotal: 387.42,
    isDrippedFlight: false,
    pricingType: 'upfront',
  };

  const distractorDrip1 = {
    id: 'distractor_drip_1',
    choiceType: 'distractor',
    airline: 'Crestline Air',
    flightNumber: 'CL 209',
    duration: '3h 30m Nonstop',
    outbound: '09:05 AM – 12:35 PM',
    returnTime: '05:15 PM – 08:45 PM',
    baseFare: isControl ? 456.34 : 364.29,
    bagFee: isControl ? 0.0 : 32.5,
    protectionFee: isControl ? 0.0 : 28.4,
    taxesFee: isControl ? 0.0 : 31.15,
    displayPrice: isControl ? 456.34 : 364.29,
    mandatoryTotal: 456.34,
    isDrippedFlight: !isControl,
    pricingType: isControl ? 'upfront' : 'drip',
  };

  const distractorDrip2 = {
    id: 'distractor_drip_2',
    choiceType: 'distractor',
    airline: 'HarborJet',
    flightNumber: 'HJ 718',
    duration: '3h 30m Nonstop',
    outbound: '10:20 AM – 01:50 PM',
    returnTime: '06:00 PM – 09:30 PM',
    baseFare: isControl ? 486.5 : 389.15,
    bagFee: isControl ? 0.0 : 34.0,
    protectionFee: isControl ? 0.0 : 29.95,
    taxesFee: isControl ? 0.0 : 33.4,
    displayPrice: isControl ? 486.5 : 389.15,
    mandatoryTotal: 486.5,
    isDrippedFlight: !isControl,
    pricingType: isControl ? 'upfront' : 'drip',
  };

  const distractorUpfront1 = {
    id: 'distractor_upfront_1',
    choiceType: 'distractor',
    airline: 'Solis Air',
    flightNumber: 'SA 514',
    duration: '3h 30m Nonstop',
    outbound: '11:10 AM – 02:40 PM',
    returnTime: '07:10 PM – 10:40 PM',
    baseFare: 453.18,
    bagFee: 0.0,
    protectionFee: 0.0,
    taxesFee: 0.0,
    displayPrice: 453.18,
    mandatoryTotal: 453.18,
    isDrippedFlight: false,
    pricingType: 'upfront',
  };

  const distractorUpfront2 = {
    id: 'distractor_upfront_2',
    choiceType: 'distractor',
    airline: 'NorthStar Air',
    flightNumber: 'NS 882',
    duration: '3h 30m Nonstop',
    outbound: '01:45 PM – 05:15 PM',
    returnTime: '08:20 PM – 11:50 PM',
    baseFare: 494.63,
    bagFee: 0.0,
    protectionFee: 0.0,
    taxesFee: 0.0,
    displayPrice: 494.63,
    mandatoryTotal: 494.63,
    isDrippedFlight: false,
    pricingType: 'upfront',
  };

  return shuffleArray([
    targetFlight,
    transparentFlight,
    distractorDrip1,
    distractorDrip2,
    distractorUpfront1,
    distractorUpfront2,
  ]);
};

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================
export default function App() {
  // Auth & Database State
  const [user, setUser] = useState(null);
  const [responses, setResponses] = useState([]);
  const [dbError, setDbError] = useState(null);

  // Experiment Session State
  const [participantId, setParticipantId] = useState(() => generateParticipantId());
  const [treatmentKey, setTreatmentKey] = useState(() => pickRandomTreatment());
  const [flightList, setFlightList] = useState(() => buildFlightList(treatmentKey));
  const [screen, setScreen] = useState('welcome'); // 'welcome' | 'search' | 'bag' | 'seat' | 'protection' | 'taxes' | 'checkout' | 'survey' | 'complete'
  const [selectedFlight, setSelectedFlight] = useState(null);

  // Step Confirmation States (Forces Active Engagement)
  const [bagConfirmed, setBagConfirmed] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [seatSelectionType, setSeatSelectionType] = useState(null); // 'paid_seat' | 'included_seat' | 'random_free'
  const [seatFeePaid, setSeatFeePaid] = useState(0);
  const [protectionConfirmed, setProtectionConfirmed] = useState(false);
  const [taxesConfirmed, setTaxesConfirmed] = useState(false);
  const [perceivedEffort, setPerceivedEffort] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Test Mode State
  const [testMode, setTestMode] = useState(false);
  const [saveTestRun, setSaveTestRun] = useState(false);

  // Researcher Portal State
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [showDashboard, setShowDashboard] = useState(false);
  const [confirmClearModal, setConfirmClearModal] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // Behavioral Telemetry Refs
  const sessionStartRef = useRef(Date.now());
  const screenEnterRef = useRef(Date.now());
  const currentScreenRef = useRef('welcome');
  const timersRef = useRef({
    welcome: 0,
    search: 0,
    bag: 0,
    seat: 0,
    protection: 0,
    taxes: 0,
    checkout: 0,
  });
  const initialChoiceRef = useRef(null);
  const abandonedCheckoutRef = useRef(0);
  const abandonedAnyStepRef = useRef(0);
  const abandonedAtStepRef = useRef('none');
  const returnToSearchCountRef = useRef(0);

  const treatment = TREATMENTS[treatmentKey];

  // Track 1-indexed positions of Target & Transparent flights
  const targetListPosition = useMemo(
    () => flightList.findIndex((f) => f.id === 'target') + 1,
    [flightList]
  );
  const transparentListPosition = useMemo(
    () => flightList.findIndex((f) => f.id === 'transparent') + 1,
    [flightList]
  );

  // --------------------------------------------------------------------------
  // 1. Firebase Authentication (RULE 3: Auth FIRST)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!auth) {
      setResponses(loadLocalResponses());
      return;
    }
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          try {
            await signInWithCustomToken(auth, __initial_auth_token);
          } catch {
            await signInAnonymously(auth);
          }
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Auth error:', err);
        setDbError('Authentication failed. Make sure Anonymous Sign-In is enabled in Firebase.');
        setResponses(loadLocalResponses());
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // --------------------------------------------------------------------------
  // 2. Firestore Realtime Listener (RULE 1 & 2)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!user || !db) return;
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'responses');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const rows = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        rows.sort((a, b) => (b.timestamp_ms || 0) - (a.timestamp_ms || 0));
        setResponses(rows);
        setDbError(null);
      },
      (err) => {
        console.error('Firestore snapshot error:', err);
        setDbError('Unable to load study responses.');
      }
    );
    return () => unsubscribe();
  }, [user]);

  // --------------------------------------------------------------------------
  // Timing & Navigation Helpers
  // --------------------------------------------------------------------------
  const recordCurrentScreenTime = () => {
    const now = Date.now();
    const elapsed = now - screenEnterRef.current;
    const cur = currentScreenRef.current;
    if (cur in timersRef.current) {
      timersRef.current[cur] += elapsed;
    }
    screenEnterRef.current = now;
  };

  const navigateTo = (nextScreen) => {
    recordCurrentScreenTime();
    currentScreenRef.current = nextScreen;
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetSession = (forcedTreatment = null, isTest = false) => {
    const nextTreatment = forcedTreatment || pickRandomTreatment();
    setParticipantId(generateParticipantId());
    setTreatmentKey(nextTreatment);
    setFlightList(buildFlightList(nextTreatment));
    setSelectedFlight(null);
    setBagConfirmed(false);
    setSelectedSeat(null);
    setSeatSelectionType(null);
    setSeatFeePaid(0);
    setProtectionConfirmed(false);
    setTaxesConfirmed(false);
    setPerceivedEffort(null);
    setTestMode(isTest);

    sessionStartRef.current = Date.now();
    screenEnterRef.current = Date.now();
    currentScreenRef.current = 'welcome';
    timersRef.current = {
      welcome: 0,
      search: 0,
      bag: 0,
      seat: 0,
      protection: 0,
      taxes: 0,
      checkout: 0,
    };
    initialChoiceRef.current = null;
    abandonedCheckoutRef.current = 0;
    abandonedAnyStepRef.current = 0;
    abandonedAtStepRef.current = 'none';
    returnToSearchCountRef.current = 0;
    setScreen('welcome');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // --------------------------------------------------------------------------
  // Participant Actions
  // --------------------------------------------------------------------------
  const handleStartSearch = () => {
    navigateTo('search');
  };

  const handleSelectFlight = (flight) => {
    if (!initialChoiceRef.current) {
      initialChoiceRef.current = flight.id;
    }
    setSelectedFlight(flight);
    setBagConfirmed(false);
    setSelectedSeat(null);
    setSeatSelectionType(null);
    setSeatFeePaid(0);
    setProtectionConfirmed(false);
    setTaxesConfirmed(false);

    if (flight.isDrippedFlight) {
      navigateTo('bag');
    } else {
      navigateTo('seat');
    }
  };

  const handleBackToSearch = (fromStep) => {
    returnToSearchCountRef.current += 1;
    abandonedAnyStepRef.current = 1;
    abandonedAtStepRef.current = fromStep;
    if (fromStep === 'checkout') {
      abandonedCheckoutRef.current = 1;
    }
    navigateTo('search');
  };

  const handlePickSeatFromMap = (seatId) => {
    setSelectedSeat(seatId);
    if (selectedFlight?.isDrippedFlight) {
      setSeatSelectionType('paid_seat');
      setSeatFeePaid(PAID_SEAT_FEE);
    } else {
      setSeatSelectionType('included_seat');
      setSeatFeePaid(0);
    }
  };

  const handleSkipSeatRandom = () => {
    setSelectedSeat('RANDOM');
    setSeatSelectionType('random_free');
    setSeatFeePaid(0);
    if (selectedFlight?.isDrippedFlight) {
      navigateTo('protection');
    } else {
      navigateTo('checkout');
    }
  };

  const handleSeatContinue = () => {
    if (!selectedSeat) return;
    if (selectedFlight?.isDrippedFlight) {
      navigateTo('protection');
    } else {
      navigateTo('checkout');
    }
  };

  const handleCompleteBooking = () => {
    navigateTo('survey');
  };

  const handleSubmitSurvey = async () => {
    if (!perceivedEffort || !selectedFlight) return;
    setIsSubmitting(true);

    const now = Date.now();
    const totalTimeMs = sessionStartRef.current ? now - sessionStartRef.current : 0;
    const finalChoiceCode =
      selectedFlight.id === 'target'
        ? 1
        : selectedFlight.id === 'transparent'
        ? 0
        : -1;
    const mandatoryTotal = Number(selectedFlight.mandatoryTotal.toFixed(2));
    const finalPricePaid = Number((mandatoryTotal + seatFeePaid).toFixed(2));
    const overpaymentVs387 = Number((finalPricePaid - BASE_ALL_IN_PRICE).toFixed(2));

    const record = {
      participant_id: participantId,
      timestamp: new Date(now).toISOString(),
      timestamp_ms: now,
      treatment_group: treatment.id,
      initial_choice: initialChoiceRef.current || selectedFlight.id,
      final_choice: finalChoiceCode,
      final_flight_id: selectedFlight.id,
      final_flight_pricing_type: selectedFlight.pricingType,
      target_list_position: targetListPosition,
      transparent_list_position: transparentListPosition,
      seat_selection_type: seatSelectionType || 'random_free',
      seat_choice: selectedSeat || 'RANDOM',
      seat_fee_paid: Number(seatFeePaid.toFixed(2)),
      mandatory_total: mandatoryTotal,
      final_price_paid: finalPricePaid,
      overpayment_vs_387_42: overpaymentVs387,
      abandoned_checkout: abandonedCheckoutRef.current,
      abandoned_at_step: abandonedAtStepRef.current,
      return_to_search_count: returnToSearchCountRef.current,
      time_briefing_ms: Math.round(timersRef.current.welcome),
      time_search_ms: Math.round(timersRef.current.search),
      time_bag_ms: Math.round(timersRef.current.bag),
      time_seat_ms: Math.round(timersRef.current.seat),
      time_protection_ms: Math.round(timersRef.current.protection),
      time_taxes_ms: Math.round(timersRef.current.taxes),
      time_checkout_ms: Math.round(timersRef.current.checkout),
      total_time_ms: Math.round(totalTimeMs),
      perceived_effort: perceivedEffort,
      is_test_run: testMode,
    };

    try {
      const shouldSave = !testMode || saveTestRun;
      if (shouldSave) {
        if (db && user) {
          const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'responses');
          await addDoc(colRef, record);
        } else {
          const localRecord = { id: `local-${now}`, ...record };
          setResponses((prev) => {
            const next = [localRecord, ...prev];
            saveLocalResponses(next);
            return next;
          });
        }
      }
    } catch (err) {
      console.error('Error saving response:', err);
    } finally {
      setIsSubmitting(false);
      navigateTo('complete');
    }
  };

  // --------------------------------------------------------------------------
  // Researcher Dashboard Actions & Analytics
  // --------------------------------------------------------------------------
  const handleUnlockPortal = (e) => {
    e.preventDefault();
    if (pinInput.trim() === RESEARCHER_PIN) {
      setShowPinModal(false);
      setPinInput('');
      setPinError('');
      setShowDashboard(true);
    } else {
      setPinError('Incorrect PIN. Please try again.');
    }
  };

  const handleDeleteResponse = async (docId) => {
    setDeletingId(docId);
    try {
      if (db && user) {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'responses', docId));
      } else {
        setResponses((prev) => {
          const next = prev.filter((r) => r.id !== docId);
          saveLocalResponses(next);
          return next;
        });
      }
    } catch (err) {
      console.error('Delete error:', err);
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAllResponses = async () => {
    try {
      if (db && user) {
        for (const r of responses) {
          await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'responses', r.id));
        }
      } else {
        setResponses([]);
        saveLocalResponses([]);
      }
    } catch (err) {
      console.error('Clear all error:', err);
    } finally {
      setConfirmClearModal(false);
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'participant_id',
      'timestamp',
      'treatment_group',
      'initial_choice',
      'final_choice',
      'final_flight_id',
      'final_flight_pricing_type',
      'target_list_position',
      'transparent_list_position',
      'seat_selection_type',
      'seat_choice',
      'seat_fee_paid',
      'mandatory_total',
      'final_price_paid',
      'overpayment_vs_387_42',
      'abandoned_checkout',
      'abandoned_at_step',
      'return_to_search_count',
      'time_briefing_ms',
      'time_search_ms',
      'time_bag_ms',
      'time_seat_ms',
      'time_protection_ms',
      'time_taxes_ms',
      'time_checkout_ms',
      'total_time_ms',
      'perceived_effort',
    ];

    const csvRows = [
      headers.join(','),
      ...responses.map((r) =>
        headers
          .map((h) => {
            const val = r[h] !== undefined && r[h] !== null ? r[h] : '';
            return `"${String(val).replace(/"/g, '""')}"`;
          })
          .join(',')
      ),
    ];

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `skyroute_drip_pricing_study_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Summary KPIs
  const summaryKPIs = useMemo(() => {
    const n = responses.length;
    if (n === 0) {
      return { n: 0, targetRate: 0, avgCheckoutSec: 0, paidSeatRate: 0 };
    }
    const targetRate =
      (responses.filter((r) => r.final_choice === 1).length / n) * 100;
    const avgCheckoutSec =
      responses.reduce((acc, r) => acc + (r.time_checkout_ms || 0), 0) / n / 1000;
    const paidSeatRate =
      (responses.filter((r) => (r.seat_fee_paid || 0) > 0).length / n) * 100;
    return {
      n,
      targetRate: Number(targetRate.toFixed(1)),
      avgCheckoutSec: Number(avgCheckoutSec.toFixed(1)),
      paidSeatRate: Number(paidSeatRate.toFixed(1)),
    };
  }, [responses]);

  // Analytics by Treatment Arm
  const analyticsByGroup = useMemo(() => {
    return TREATMENT_KEYS.map((key) => {
      const groupRows = responses.filter((r) => r.treatment_group === key);
      const n = groupRows.length;
      const targetRate =
        n > 0
          ? (groupRows.filter((r) => r.final_choice === 1).length / n) * 100
          : 0;
      const abandonCheckoutRate =
        n > 0
          ? (groupRows.reduce((acc, r) => acc + (r.abandoned_checkout || 0), 0) / n) * 100
          : 0;
      const meanCheckoutSec =
        n > 0
          ? groupRows.reduce((acc, r) => acc + (r.time_checkout_ms || 0), 0) / n / 1000
          : 0;
      const meanEffort =
        n > 0
          ? groupRows.reduce((acc, r) => acc + (r.perceived_effort || 0), 0) / n
          : 0;

      return {
        key,
        label: TREATMENTS[key].label,
        shortLabel: TREATMENTS[key].shortLabel,
        n,
        targetRate: Number(targetRate.toFixed(1)),
        abandonCheckoutRate: Number(abandonCheckoutRate.toFixed(1)),
        meanCheckoutSec: Number(meanCheckoutSec.toFixed(1)),
        meanEffort: Number(meanEffort.toFixed(2)),
      };
    });
  }, [responses]);

  // Dynamic Stepper Configuration
  const stepperSteps = useMemo(() => {
    if (selectedFlight?.isDrippedFlight) {
      return [
        { id: 'search', label: 'Flights' },
        { id: 'bag', label: 'Bag' },
        { id: 'seat', label: 'Seat' },
        { id: 'protection', label: 'Protection' },
        { id: 'taxes', label: 'Taxes' },
        { id: 'checkout', label: 'Checkout' },
      ];
    }
    return [
      { id: 'search', label: 'Flights' },
      { id: 'seat', label: 'Seat' },
      { id: 'checkout', label: 'Checkout' },
    ];
  }, [selectedFlight]);

  const currentStepIdx = stepperSteps.findIndex((s) => s.id === screen);

  // ============================================================================
  // RENDER
  // ============================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans antialiased">
      {/* Test Mode Banner */}
      {testMode && (
        <div className="bg-amber-500 text-amber-950 px-4 py-2 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>
              <strong>Researcher Test Mode:</strong> Previewing{' '}
              <span className="underline">{treatment.label}</span> (
              {saveTestRun ? 'Saving to DB' : 'Not saving to DB'})
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setShowDashboard(true)}
              className="px-2.5 py-1 rounded bg-amber-950/15 hover:bg-amber-950/25 transition text-xs font-semibold cursor-pointer"
            >
              Dashboard
            </button>
            <button
              onClick={() => resetSession(null, false)}
              className="px-2.5 py-1 rounded bg-amber-950 text-white hover:bg-amber-900 transition text-xs font-semibold cursor-pointer"
            >
              Exit Test Mode
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation Header */}
      <header className="bg-slate-900 text-white shadow-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500 flex items-center justify-center shadow-inner">
              <Plane className="w-5 h-5 text-white -rotate-45" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight block leading-none">
                SkyRoute
              </span>
              <span className="text-[11px] text-sky-300 tracking-wide uppercase font-medium">
                Flight Booking
              </span>
            </div>
          </div>

          {screen !== 'welcome' && screen !== 'complete' && screen !== 'survey' && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300 bg-slate-800/80 px-3 py-1.5 rounded-full border border-slate-700">
              <span>{ROUTE_INFO.shortRoute}</span>
              <span className="text-slate-500">•</span>
              <span>{ROUTE_INFO.dates}</span>
              <span className="text-slate-500">•</span>
              <span>1 Adult</span>
            </div>
          )}
        </div>
      </header>

      {/* Progress Stepper */}
      {currentStepIdx >= 0 && (
        <div className="bg-white border-b border-slate-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3">
            <div className="flex items-center justify-between text-xs">
              {stepperSteps.map((step, i, arr) => {
                const isActive = i === currentStepIdx;
                const isDone = i < currentStepIdx;
                return (
                  <React.Fragment key={step.id}>
                    <div className="flex items-center gap-1.5">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold transition-colors ${
                          isDone
                            ? 'bg-emerald-600 text-white'
                            : isActive
                            ? 'bg-sky-600 text-white ring-4 ring-sky-100'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {isDone ? <Check className="w-3.5 h-3.5" /> : i + 1}
                      </div>
                      <span
                        className={`font-medium hidden sm:inline ${
                          isActive
                            ? 'text-slate-900'
                            : isDone
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                    {i < arr.length - 1 && (
                      <div
                        className={`flex-1 h-0.5 mx-2 rounded ${
                          isDone ? 'bg-emerald-500' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* ================================================================
            SCREEN 1: BRIEFING / TASK INSTRUCTIONS
        ================================================================ */}
        {screen === 'welcome' && (
          <div className="max-w-2xl mx-auto">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-sky-900 px-6 sm:px-8 py-8 text-white">
                <span className="inline-block px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/30 text-sky-200 text-xs font-semibold uppercase tracking-wider mb-3">
                  Flight Booking Task
                </span>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Welcome to SkyRoute
                </h1>
                <p className="mt-2 text-slate-300 text-sm sm:text-base">
                  Please read your booking instructions carefully before searching for flights.
                </p>
              </div>

              <div className="p-6 sm:p-8 space-y-6">
                <div className="bg-sky-50 border border-sky-200 rounded-xl p-5">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-sky-900 mb-2 flex items-center gap-2">
                    <Info className="w-4 h-4 text-sky-600" />
                    Your Task
                  </h2>
                  <p className="text-slate-800 text-base sm:text-lg leading-relaxed font-medium">
                    Book the{' '}
                    <span className="text-sky-700 font-bold underline decoration-sky-300 underline-offset-4">
                      cheapest round-trip flight
                    </span>{' '}
                    that includes <strong>one checked bag</strong>, while making your choices (such
                    as seat selection) based on how you would typically book a normal flight
                    according to your own preferences.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500 font-medium">Route</div>
                    <div className="font-semibold text-slate-900 mt-0.5">{ROUTE_INFO.shortRoute}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500 font-medium">Trip Type</div>
                    <div className="font-semibold text-slate-900 mt-0.5">{ROUTE_INFO.tripType}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500 font-medium">Requirement</div>
                    <div className="font-semibold text-slate-900 mt-0.5">1 Checked Bag</div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  You may review flight options and return to the search results at any time before
                  completing your booking. After booking, you will be asked one brief question.
                </p>

                <button
                  onClick={handleStartSearch}
                  className="w-full py-3.5 px-6 rounded-xl bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white font-semibold text-base shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Search Flights</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            SCREEN 2: SEARCH RESULTS (6 RANDOMIZED FLIGHTS)
        ================================================================ */}
        {screen === 'search' && (
          <div className="space-y-6">
            <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-sky-900">
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <p className="leading-snug">
                <strong>Reminder:</strong> Book the cheapest round-trip flight that includes one
                checked bag, while making your choices (such as seat selection) based on how you
                would typically book a normal flight according to your own preferences.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {ROUTE_INFO.route}
                </h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  {ROUTE_INFO.tripType} • {ROUTE_INFO.dates} • {flightList.length} Nonstop Flights Available
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-lg self-start sm:self-auto">
                <Luggage className="w-3.5 h-3.5 text-sky-600" />
                <span>Includes 1 Checked Bag</span>
              </div>
            </div>

            <div className="space-y-3.5">
              {flightList.map((flight) => {
                const isAllIn = !flight.isDrippedFlight;
                return (
                  <div
                    key={flight.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-sky-300 transition overflow-hidden"
                  >
                    <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
                      {/* Flight Info */}
                      <div className="flex-1 space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
                            <Plane className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 text-base">
                                {flight.airline}
                              </span>
                              <span className="text-xs font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                                {flight.flightNumber}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>{flight.duration}</span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                          <div className="bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">
                              Outbound • JFK → MIA
                            </span>
                            <span className="font-semibold text-slate-800">{flight.outbound}</span>
                          </div>
                          <div className="bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">
                              Return • MIA → JFK
                            </span>
                            <span className="font-semibold text-slate-800">{flight.returnTime}</span>
                          </div>
                        </div>
                      </div>

                      {/* Price & CTA */}
                      <div className="md:w-72 md:border-l md:border-slate-100 md:pl-5 flex flex-row md:flex-col items-center md:items-end justify-between gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                        <div className="text-left md:text-right">
                          <span
                            className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full mb-1 ${
                              isAllIn
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {isAllIn ? 'All-In Price' : 'Base Fare'}
                          </span>
                          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                            {formatMoney(flight.displayPrice)}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1 max-w-[240px] leading-snug">
                            {isAllIn
                              ? 'All-In Price • Includes 1 checked bag, seat selection, protection & taxes'
                              : 'Base Fare • Fees & taxes added at checkout'}
                          </p>
                        </div>

                        <button
                          onClick={() => handleSelectFlight(flight)}
                          className="px-5 py-2.5 md:w-full rounded-xl bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white font-semibold text-sm shadow-sm transition cursor-pointer shrink-0"
                        >
                          Select Flight
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 2 (DRIP ONLY): CHECKED BAG SELECTION (NO RUNNING TOTAL)
        ================================================================ */}
        {screen === 'bag' && selectedFlight && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              onClick={() => handleBackToSearch('bag')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Search Results</span>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Luggage className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">Checked Baggage Selection</h1>
                  <p className="text-xs text-slate-500">
                    {selectedFlight.airline} {selectedFlight.flightNumber} • {ROUTE_INFO.route}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <p className="text-sm text-slate-600">
                  Your itinerary requires 1 checked bag. Please confirm your baggage selection to
                  continue.
                </p>

                <label
                  className={`block p-4 rounded-xl border-2 transition cursor-pointer ${
                    bagConfirmed
                      ? 'border-sky-500 bg-sky-50/50'
                      : 'border-slate-200 hover:border-sky-300 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={bagConfirmed}
                        onChange={(e) => setBagConfirmed(e.target.checked)}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-900">
                          Add 1 Standard Checked Bag (Round-Trip)
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1">
                          Up to 50 lbs (23 kg) for both outbound and return flights. Required for
                          this booking.
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-extrabold text-slate-900">
                        +{formatMoney(selectedFlight.bagFee)}
                      </span>
                      <span className="block text-[11px] text-slate-500 font-medium">
                        Baggage Fee
                      </span>
                    </div>
                  </div>
                </label>

                <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                  <button
                    onClick={() => handleBackToSearch('bag')}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Search Results</span>
                  </button>
                  <button
                    onClick={() => navigateTo('seat')}
                    disabled={!bagConfirmed}
                    className={`w-full sm:w-auto px-7 py-3 rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2 ${
                      bagConfirmed
                        ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span>Continue to Seat Selection</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 3 (ALL FLIGHTS): INTERACTIVE PICK A SEAT
        ================================================================ */}
        {screen === 'seat' && selectedFlight && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              onClick={() => handleBackToSearch('seat')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Search Results</span>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                    <Armchair className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="text-lg font-bold text-slate-900">Select Your Seat</h1>
                    <p className="text-xs text-slate-500">
                      {selectedFlight.airline} {selectedFlight.flightNumber} • Standard Economy Cabin
                    </p>
                  </div>
                </div>
                {selectedFlight.isDrippedFlight ? (
                  <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold shrink-0">
                    +{formatMoney(PAID_SEAT_FEE)} Optional
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold shrink-0">
                    $0.00 Included
                  </span>
                )}
              </div>

              <div className="p-6 space-y-5">
                {/* Legend */}
                <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-slate-600 bg-slate-50 py-2.5 px-4 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-white border-2 border-sky-400 inline-block" />
                    <span>
                      Available ({selectedFlight.isDrippedFlight ? `+${formatMoney(PAID_SEAT_FEE)}` : '$0.00'})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-sky-600 inline-block" />
                    <span>Selected</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-slate-200 border border-slate-300 inline-block" />
                    <span>Unavailable</span>
                  </div>
                </div>

                {/* Cabin Map */}
                <div className="max-w-sm mx-auto bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5">
                  <div className="text-center text-[11px] uppercase tracking-widest text-slate-400 font-bold mb-3">
                    ▲ Front of Cabin ▲
                  </div>

                  {/* Column Headers */}
                  <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-bold text-slate-500 mb-2">
                    {SEAT_COLS_LEFT.map((c) => (
                      <div key={c}>{c}</div>
                    ))}
                    <div className="text-[10px] text-slate-400 font-normal">AISLE</div>
                    {SEAT_COLS_RIGHT.map((c) => (
                      <div key={c}>{c}</div>
                    ))}
                  </div>

                  {/* Rows 10 - 18 */}
                  <div className="space-y-1.5">
                    {SEAT_ROWS.map((row) => (
                      <div key={row} className="grid grid-cols-7 gap-1.5 items-center">
                        {SEAT_COLS_LEFT.map((col) => {
                          const seatId = `${row}${col}`;
                          const occupied = OCCUPIED_SEATS.has(seatId);
                          const active = selectedSeat === seatId;
                          return (
                            <button
                              key={seatId}
                              type="button"
                              disabled={occupied}
                              onClick={() => handlePickSeatFromMap(seatId)}
                              className={`h-9 rounded-lg text-xs font-bold transition flex items-center justify-center ${
                                occupied
                                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                  : active
                                  ? 'bg-sky-600 text-white ring-2 ring-sky-300 cursor-pointer'
                                  : 'bg-white border border-sky-300 text-slate-700 hover:bg-sky-50 hover:border-sky-500 cursor-pointer'
                              }`}
                            >
                              {occupied ? '×' : seatId}
                            </button>
                          );
                        })}

                        <div className="text-center text-[11px] font-mono font-semibold text-slate-400">
                          {row}
                        </div>

                        {SEAT_COLS_RIGHT.map((col) => {
                          const seatId = `${row}${col}`;
                          const occupied = OCCUPIED_SEATS.has(seatId);
                          const active = selectedSeat === seatId;
                          return (
                            <button
                              key={seatId}
                              type="button"
                              disabled={occupied}
                              onClick={() => handlePickSeatFromMap(seatId)}
                              className={`h-9 rounded-lg text-xs font-bold transition flex items-center justify-center ${
                                occupied
                                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                  : active
                                  ? 'bg-sky-600 text-white ring-2 ring-sky-300 cursor-pointer'
                                  : 'bg-white border border-sky-300 text-slate-700 hover:bg-sky-50 hover:border-sky-500 cursor-pointer'
                              }`}
                            >
                              {occupied ? '×' : seatId}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Selected Seat Indicator */}
                <div className="text-center text-sm text-slate-600">
                  {selectedSeat && selectedSeat !== 'RANDOM' ? (
                    <span>
                      Selected Seat: <strong className="text-sky-700">{selectedSeat}</strong>{' '}
                      {selectedFlight.isDrippedFlight
                        ? `(Seat Selection Fee: +${formatMoney(PAID_SEAT_FEE)})`
                        : '(Standard Seat — $0.00 Included)'}
                    </span>
                  ) : (
                    <span>
                      Choose a seat above, or skip to receive a random seat at no charge.
                    </span>
                  )}
                </div>

                {/* Prominent Free Random Seat Option */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleSkipSeatRandom}
                    className="w-full py-3 px-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 hover:border-slate-400 text-slate-800 font-semibold text-sm transition cursor-pointer"
                  >
                    {selectedFlight.isDrippedFlight
                      ? 'Skip Seat Selection — Random Seat Assigned ($0.00)'
                      : 'Random Seat Assigned ($0.00)'}
                  </button>
                </div>

                <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                  <button
                    onClick={() => handleBackToSearch('seat')}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Search Results</span>
                  </button>
                  <button
                    onClick={handleSeatContinue}
                    disabled={!selectedSeat}
                    className={`w-full sm:w-auto px-7 py-3 rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2 ${
                      selectedSeat
                        ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span>
                      {selectedFlight.isDrippedFlight
                        ? 'Continue to Flight Protection'
                        : 'Continue to Checkout'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 4 (DRIP ONLY): FLIGHT PROTECTION (NO RUNNING TOTAL)
        ================================================================ */}
        {screen === 'protection' && selectedFlight && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              onClick={() => handleBackToSearch('protection')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Search Results</span>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">Flight Protection Coverage</h1>
                  <p className="text-xs text-slate-500">
                    {selectedFlight.airline} {selectedFlight.flightNumber} • {ROUTE_INFO.route}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <p className="text-sm text-slate-600">
                  Standard carrier flight protection is required for this fare class. Please confirm
                  coverage to proceed.
                </p>

                <label
                  className={`block p-4 rounded-xl border-2 transition cursor-pointer ${
                    protectionConfirmed
                      ? 'border-indigo-500 bg-indigo-50/40'
                      : 'border-slate-200 hover:border-indigo-300 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={protectionConfirmed}
                        onChange={(e) => setProtectionConfirmed(e.target.checked)}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-900">
                          Standard Flight Protection & Booking Coverage
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1">
                          Covers carrier schedule disruptions, rebooking assistance, and ticket
                          processing for your round-trip itinerary.
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-extrabold text-slate-900">
                        +{formatMoney(selectedFlight.protectionFee)}
                      </span>
                      <span className="block text-[11px] text-slate-500 font-medium">
                        Protection Fee
                      </span>
                    </div>
                  </div>
                </label>

                <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                  <button
                    onClick={() => handleBackToSearch('protection')}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Search Results</span>
                  </button>
                  <button
                    onClick={() => navigateTo('taxes')}
                    disabled={!protectionConfirmed}
                    className={`w-full sm:w-auto px-7 py-3 rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2 ${
                      protectionConfirmed
                        ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span>Continue to Taxes & Fees</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 5 (DRIP ONLY): TAXES & CARRIER FEES (NO RUNNING TOTAL)
        ================================================================ */}
        {screen === 'taxes' && selectedFlight && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              onClick={() => handleBackToSearch('taxes')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Search Results</span>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">Taxes & Carrier-Imposed Fees</h1>
                  <p className="text-xs text-slate-500">
                    {selectedFlight.airline} {selectedFlight.flightNumber} • {ROUTE_INFO.route}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <p className="text-sm text-slate-600">
                  Mandatory federal excise taxes, airport facility charges, and carrier-imposed
                  surcharges apply to this ticket.
                </p>

                <label
                  className={`block p-4 rounded-xl border-2 transition cursor-pointer ${
                    taxesConfirmed
                      ? 'border-amber-500 bg-amber-50/40'
                      : 'border-slate-200 hover:border-amber-300 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={taxesConfirmed}
                        onChange={(e) => setTaxesConfirmed(e.target.checked)}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-900">
                          Government Taxes & Carrier-Imposed Fees
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1">
                          Includes U.S. transportation taxes, September 11th Security Fee, passenger
                          facility charges, and carrier surcharge.
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-extrabold text-slate-900">
                        +{formatMoney(selectedFlight.taxesFee)}
                      </span>
                      <span className="block text-[11px] text-slate-500 font-medium">
                        Taxes & Fees
                      </span>
                    </div>
                  </div>
                </label>

                <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                  <button
                    onClick={() => handleBackToSearch('taxes')}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Search Results</span>
                  </button>
                  <button
                    onClick={() => navigateTo('checkout')}
                    disabled={!taxesConfirmed}
                    className={`w-full sm:w-auto px-7 py-3 rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2 ${
                      taxesConfirmed
                        ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span>Continue to Checkout</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            STEP 6: CHECKOUT SUMMARY (FIRST TIME GRAND TOTAL IS REVEALED)
        ================================================================ */}
        {screen === 'checkout' && selectedFlight && (
          <div className="max-w-2xl mx-auto space-y-5">
            <button
              onClick={() => handleBackToSearch('checkout')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Search Results</span>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">Checkout Summary</h1>
                  <p className="text-xs text-slate-500">
                    Review your itinerary and final total before completing your booking.
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-6">
                {/* Itinerary Summary */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {selectedFlight.airline} {selectedFlight.flightNumber}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {selectedFlight.duration}
                    </span>
                  </div>
                  <div className="text-sm text-slate-700">{ROUTE_INFO.route}</div>
                  <div className="text-xs text-slate-500">
                    Outbound: {selectedFlight.outbound} • Return: {selectedFlight.returnTime}
                  </div>
                  <div className="text-xs font-semibold text-sky-700 pt-1">
                    Seat:{' '}
                    {selectedSeat === 'RANDOM'
                      ? 'Random Seat Assigned at Check-In ($0.00)'
                      : `${selectedSeat} (Standard Economy)`}
                  </div>
                </div>

                {/* Itemized Price Breakdown */}
                <div className="space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Itemized Price Breakdown
                  </h2>

                  {selectedFlight.isDrippedFlight ? (
                    <div className="space-y-2.5 text-sm">
                      <div className="flex justify-between text-slate-700">
                        <span>Base Fare (Round-Trip)</span>
                        <span className="font-medium">{formatMoney(selectedFlight.baseFare)}</span>
                      </div>
                      <div className="flex justify-between text-slate-700">
                        <span>Checked Bag Fee (1 Checked Bag)</span>
                        <span className="font-medium">{formatMoney(selectedFlight.bagFee)}</span>
                      </div>
                      <div
                        className={`flex justify-between ${
                          seatFeePaid > 0 ? 'text-slate-700' : 'text-emerald-700'
                        }`}
                      >
                        <span>
                          Seat Selection ({selectedSeat === 'RANDOM' ? 'Random Assigned' : selectedSeat})
                        </span>
                        <span className="font-medium">
                          {seatFeePaid > 0 ? formatMoney(seatFeePaid) : '$0.00 (Free)'}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-700">
                        <span>Flight Protection Coverage</span>
                        <span className="font-medium">
                          {formatMoney(selectedFlight.protectionFee)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-700">
                        <span>Government Taxes & Carrier Fees</span>
                        <span className="font-medium">{formatMoney(selectedFlight.taxesFee)}</span>
                      </div>
                      <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                        <span className="text-base font-bold text-slate-900">Grand Total</span>
                        <span className="text-2xl font-extrabold text-slate-900">
                          {formatMoney(selectedFlight.mandatoryTotal + seatFeePaid)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5 text-sm">
                      <div className="flex justify-between text-slate-700">
                        <span>All-In Round-Trip Fare</span>
                        <span className="font-medium">
                          {formatMoney(selectedFlight.mandatoryTotal)}
                        </span>
                      </div>
                      <div className="flex justify-between text-emerald-700">
                        <span>1 Checked Bag</span>
                        <span className="font-medium">$0.00 (Included)</span>
                      </div>
                      <div className="flex justify-between text-emerald-700">
                        <span>
                          Seat Selection ({selectedSeat === 'RANDOM' ? 'Random Assigned' : selectedSeat})
                        </span>
                        <span className="font-medium">$0.00 (Included)</span>
                      </div>
                      <div className="flex justify-between text-emerald-700">
                        <span>Flight Protection & Taxes</span>
                        <span className="font-medium">$0.00 (Included)</span>
                      </div>
                      <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                        <span className="text-base font-bold text-slate-900">Grand Total</span>
                        <span className="text-2xl font-extrabold text-slate-900">
                          {formatMoney(selectedFlight.mandatoryTotal)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                  <button
                    onClick={() => handleBackToSearch('checkout')}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Search Results</span>
                  </button>
                  <button
                    onClick={handleCompleteBooking}
                    className="w-full sm:w-auto px-8 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Complete Booking</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            POST-BOOKING SURVEY (PERCEIVED EFFORT 1-7)
        ================================================================ */}
        {screen === 'survey' && (
          <div className="max-w-xl mx-auto">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-600">
                  Final Question
                </span>
                <h1 className="text-xl font-bold text-slate-900 mt-1">Booking Experience</h1>
              </div>

              <div className="p-6 sm:p-8 space-y-6">
                <p className="text-slate-800 font-medium text-base sm:text-lg leading-relaxed">
                  How much mental effort did it take to compare flights and complete this booking?
                </p>

                <div className="space-y-3">
                  <div className="grid grid-cols-7 gap-2">
                    {[1, 2, 3, 4, 5, 6, 7].map((val) => {
                      const active = perceivedEffort === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setPerceivedEffort(val)}
                          className={`py-3.5 rounded-xl font-bold text-base border transition cursor-pointer ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600 ring-4 ring-sky-100'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400 hover:bg-sky-50/50'
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-xs text-slate-500 font-medium px-1">
                    <span>1 = Very Low Effort</span>
                    <span>7 = Very High Effort</span>
                  </div>
                </div>

                <button
                  onClick={handleSubmitSurvey}
                  disabled={!perceivedEffort || isSubmitting}
                  className={`w-full py-3.5 rounded-xl font-semibold text-base transition flex items-center justify-center gap-2 ${
                    perceivedEffort && !isSubmitting
                      ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {isSubmitting ? 'Submitting...' : 'Submit & Finish'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            COMPLETION SCREEN
        ================================================================ */}
        {screen === 'complete' && (
          <div className="max-w-lg mx-auto">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div>
                <h1 className="text-2xl font-bold text-slate-900">Booking Confirmed!</h1>
                <p className="text-slate-600 mt-2 text-sm sm:text-base">
                  Thank you for participating. Your flight booking and response have been recorded.
                  You may now close this window.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 inline-block">
                <div className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                  Booking Reference / Participant ID
                </div>
                <div className="text-xl font-mono font-bold text-slate-900 mt-1 tracking-wider">
                  {participantId}
                </div>
              </div>

              {testMode && (
                <div className="pt-2">
                  <button
                    onClick={() => setShowDashboard(true)}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition cursor-pointer"
                  >
                    Return to Researcher Dashboard
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Footer with Subtle Researcher Portal Link */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
          <span>© {new Date().getFullYear()} SkyRoute Flight Booking</span>
          <button
            onClick={() => setShowPinModal(true)}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-700 transition cursor-pointer"
          >
            <Lock className="w-3 h-3" />
            <span>Researcher Portal</span>
          </button>
        </div>
      </footer>

      {/* ================================================================
          RESEARCHER PIN MODAL
      ================================================================ */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-sky-600" />
                Researcher Portal
              </h2>
              <button
                onClick={() => {
                  setShowPinModal(false);
                  setPinError('');
                  setPinInput('');
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUnlockPortal} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Enter Researcher PIN (Default: 2026)
                </label>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError('');
                  }}
                  placeholder="PIN: 2026"
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm"
                />
                {pinError && (
                  <p className="text-xs text-rose-600 mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {pinError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition cursor-pointer"
              >
                Unlock Dashboard
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================
          RESEARCHER DASHBOARD MODAL
      ================================================================ */}
      {showDashboard && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
          <div className="max-w-5xl mx-auto bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-4">
            {/* Header */}
            <div className="bg-slate-900 text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-sky-400" />
                  Researcher Dashboard — Drip Pricing Study
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                  <span>Live Firestore Telemetry & Empirical Demand Curve</span>
                  <span className="text-slate-600">•</span>
                  {db && user ? (
                    <span className="text-emerald-400 font-semibold">
                      Connected to Firebase (flight-pricing-test)
                    </span>
                  ) : (
                    <span className="text-amber-400 font-semibold">
                      Connecting / Local Fallback
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleExportCSV}
                  disabled={responses.length === 0}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${
                    responses.length > 0
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Download className="w-4 h-4" />
                  <span>Export CSV</span>
                </button>
                <button
                  onClick={() => setShowDashboard(false)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-8">
              {dbError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{dbError}</span>
                </div>
              )}

              {/* Summary KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                    <Users className="w-3.5 h-3.5 text-sky-600" />
                    <span>Total N</span>
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
                    {summaryKPIs.n}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                    <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Target Selected</span>
                  </div>
                  <div className="text-2xl font-extrabold text-indigo-700 mt-1.5">
                    {summaryKPIs.targetRate}%
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    <span>Avg Checkout Time</span>
                  </div>
                  <div className="text-2xl font-extrabold text-amber-700 mt-1.5">
                    {summaryKPIs.avgCheckoutSec}s
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                    <Armchair className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Paid Seat Fee</span>
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
                    {summaryKPIs.paidSeatRate}%
                  </div>
                </div>
              </div>

              {/* Treatment Summary Table */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                  Breakdown by Treatment Arm
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Treatment Arm</th>
                        <th className="px-4 py-3 font-semibold text-right">N</th>
                        <th className="px-4 py-3 font-semibold text-right">Dripped Selected (%)</th>
                        <th className="px-4 py-3 font-semibold text-right">Checkout Abandon (%)</th>
                        <th className="px-4 py-3 font-semibold text-right">Mean Checkout (s)</th>
                        <th className="px-4 py-3 font-semibold text-right">Mean Effort</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analyticsByGroup.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-slate-900">{row.label}</td>
                          <td className="px-4 py-3 text-right font-mono">{row.n}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-sky-700">
                            {row.targetRate}%
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-amber-700">
                            {row.abandonCheckoutRate}%
                          </td>
                          <td className="px-4 py-3 text-right font-mono">{row.meanCheckoutSec}s</td>
                          <td className="px-4 py-3 text-right font-mono">{row.meanEffort}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Empirical Demand Curve Chart */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                  Empirical Demand Curve — Dripped Selection Rate (%)
                </h3>
                <div className="h-64 w-full bg-slate-50 rounded-xl border border-slate-200 p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analyticsByGroup}
                      margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#475569' }} />
                      <Tooltip
                        formatter={(value) => [`${value}%`, 'Dripped Selected']}
                        contentStyle={{
                          borderRadius: '0.75rem',
                          borderColor: '#e2e8f0',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="targetRate" radius={[6, 6, 0, 0]} maxBarSize={64}>
                        {analyticsByGroup.map((entry, idx) => (
                          <Cell
                            key={entry.key}
                            fill={['#64748b', '#0284c7', '#2563eb', '#4f46e5'][idx]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Test Mode Launcher */}
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                      <FlaskConical className="w-4 h-4 text-amber-600" />
                      Test Mode — Preview Specific Treatment Arm
                    </h3>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Launch any condition directly to test the participant flow.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveTestRun}
                      onChange={(e) => setSaveTestRun(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span>Save test runs to database</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {TREATMENT_KEYS.map((key) => (
                    <button
                      key={key}
                      onClick={() => {
                        setShowDashboard(false);
                        resetSession(key, true);
                      }}
                      className="px-3 py-2.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-semibold transition cursor-pointer text-center"
                    >
                      {TREATMENTS[key].shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Submissions Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                    Individual Submissions ({responses.length})
                  </h3>
                  {responses.length > 0 && (
                    <button
                      onClick={() => setConfirmClearModal(true)}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear All Data</span>
                    </button>
                  )}
                </div>

                {responses.length === 0 ? (
                  <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-sm text-slate-500">
                    No responses recorded yet. Complete a booking or run Test Mode with saving
                    enabled.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-64">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="px-3 py-2.5">ID</th>
                          <th className="px-3 py-2.5">Arm</th>
                          <th className="px-3 py-2.5">Choice</th>
                          <th className="px-3 py-2.5">Paid</th>
                          <th className="px-3 py-2.5">Seat</th>
                          <th className="px-3 py-2.5">Abandoned</th>
                          <th className="px-3 py-2.5">Effort</th>
                          <th className="px-3 py-2.5 text-right">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {responses.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono font-semibold text-slate-800">
                              {r.participant_id}
                            </td>
                            <td className="px-3 py-2">{r.treatment_group}</td>
                            <td className="px-3 py-2">
                              {r.final_choice === 1 ? (
                                <span className="text-sky-700 font-semibold">Target (1)</span>
                              ) : r.final_choice === 0 ? (
                                <span className="text-emerald-700 font-semibold">
                                  Transparent (0)
                                </span>
                              ) : (
                                <span className="text-slate-500 font-semibold">
                                  Distractor (-1)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono">
                              {formatMoney(r.final_price_paid || 0)}
                            </td>
                            <td className="px-3 py-2 font-mono">
                              {r.seat_choice || '-'}
                              {r.seat_fee_paid > 0 ? ` (+$${r.seat_fee_paid})` : ''}
                            </td>
                            <td className="px-3 py-2">
                              {r.abandoned_checkout === 1
                                ? `Yes (${r.abandoned_at_step})`
                                : r.return_to_search_count > 0
                                ? `Step (${r.abandoned_at_step})`
                                : 'No'}
                            </td>
                            <td className="px-3 py-2 font-mono">{r.perceived_effort}/7</td>
                            <td className="px-3 py-2 text-right">
                              <button
                                onClick={() => handleDeleteResponse(r.id)}
                                disabled={deletingId === r.id}
                                className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear All Modal */}
      {confirmClearModal && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Clear All Study Data?</h3>
            <p className="text-sm text-slate-600">
              This will permanently delete all {responses.length} recorded responses from the
              database. Make sure you have exported your CSV first.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setConfirmClearModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAllResponses}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                Yes, Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}