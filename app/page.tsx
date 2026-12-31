"use client";

import { BrowserQRCodeReader } from '@zxing/browser';
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { decryptQrFields, PUBLIC_QR_DECRYPTION_PASSWORD } from '../lib/qr-decryption';

type TicketTransaction = {
  id: string;
  customerName: string;
  customerContact: string;
  ticketHolderPhone: string;
  voucherId: string;
  voucherCode: string;
  bookingDateTime: string;
  eventName: string;
  eventOrganizer: string;
  eventDateTime: string;
  paymentPhone: string;
  paymentMethod: string;
  paymentReference: string;
  quantity: number;
  totalPrice: number;
  invitedToName: string;
  invitedContact: string;
  status: 'Booked' | 'Redeemed';
  ticketType: string;
  qrCipherText?: string;
  qrCompanyId?: string;
  qrBranchId?: string;
  redemptionCompanyId?: string;
  redemptionBranchId?: string;
};

function getRedemptionAssignment(ticket: TicketTransaction) {
  const companyId = ticket.qrCompanyId ?? ticket.redemptionCompanyId;
  const branchId = ticket.qrBranchId ?? ticket.redemptionBranchId;
  return companyId && branchId ? { companyId, branchId } : null;
}

type Summary = {
  totalRevenue: number;
  totalBookings: number;
  totalRedeemed: number;
  redeemedPercent: number;
  notRedeemed: number;
  notRedeemedPercent: number;
};

function buildSummaryFromTransactions(transactions: TicketTransaction[]): Summary {
  const totalRevenue = transactions.reduce((sum, transaction) => sum + (Number(transaction.totalPrice) || 0), 0);
  const totalBookings = transactions.reduce((sum, transaction) => sum + (Number(transaction.quantity) || 0), 0);
  const totalRedeemed = transactions
    .filter((transaction) => transaction.status === 'Redeemed')
    .reduce((sum, transaction) => sum + (Number(transaction.quantity) || 0), 0);
  const notRedeemed = totalBookings - totalRedeemed;

  return {
    totalRevenue,
    totalBookings,
    totalRedeemed,
    redeemedPercent: totalBookings > 0 ? Number(((totalRedeemed / totalBookings) * 100).toFixed(1)) : 0,
    notRedeemed,
    notRedeemedPercent: totalBookings > 0 ? Number((((totalBookings - totalRedeemed) / totalBookings) * 100).toFixed(1)) : 0,
  };
}

function ticketTypeFrom(transaction: Record<string, unknown>) {
  const key = Object.keys(transaction).find((candidate) => {
    const normalized = candidate.toLowerCase();
    return normalized === 'tickettype' || normalized === 'ticket_type';
  });
  const value = key ? transaction[key] : undefined;
  if (typeof value !== 'string' && typeof value !== 'number') return 'Unknown';

  const ticketType = String(value).trim();
  const knownTypes: Record<string, string> = {
    regular: 'Regular',
    vip: 'VIP',
    vvip: 'VVIP',
  };
  return (knownTypes[ticketType.toLowerCase()] ?? ticketType) || 'Unknown';
}

function mapApiTransactionToTicket(transaction: Record<string, unknown>): TicketTransaction {
  const status = String(
    transaction.lastStateDesc ?? transaction.state ?? transaction.status ?? 'Booked'
  ).toLowerCase();

  return {
    id: String(transaction.voucherId ?? transaction.id ?? transaction.txn_id ?? transaction.voucherCode ?? 'unknown'),
    customerName: String(transaction.ticketHolder ?? transaction.customerName ?? transaction.customer_name ?? transaction.name ?? 'N/A'),
    customerContact: String(transaction.ticketHolderPhone ?? transaction.customerContact ?? transaction.customer_contact ?? transaction.contact ?? 'N/A'),
    ticketHolderPhone: String(transaction.ticketHolderPhone ?? transaction.customerContact ?? transaction.customer_contact ?? transaction.contact ?? transaction.paymentPhone ?? transaction.payment_phone ?? 'N/A'),
    voucherId: String(transaction.voucherId ?? transaction.voucher_id ?? ''),
    voucherCode: String(transaction.voucherCode ?? transaction.voucher_code ?? transaction.code ?? 'N/A'),
    bookingDateTime: String(transaction.issuedDate ?? transaction.bookingDateTime ?? transaction.booking_date ?? transaction.createdDate ?? new Date().toISOString()),
    eventName: String(transaction.eventName ?? transaction.event_name ?? transaction.event ?? 'N/A'),
    eventOrganizer: String(transaction.eventOrganizerName ?? transaction.eventOrganizer ?? transaction.organizer_name ?? transaction.organizer ?? 'N/A'),
    eventDateTime: String(transaction.eventStartDate ?? transaction.eventDateTime ?? transaction.event_date ?? transaction.event_datetime ?? new Date().toISOString()),
    paymentPhone: String(transaction.ticketHolderPhone ?? transaction.paymentPhone ?? transaction.payment_phone ?? 'N/A'),
    paymentMethod: String(transaction.paymentMethod ?? transaction.payment_method ?? 'Unknown'),
    paymentReference: String(transaction.paymentReference ?? transaction.payment_ref ?? transaction.reference ?? 'N/A'),
    quantity: Number(transaction.quantity ?? transaction.qty ?? 1) || 1,
    totalPrice: Number(transaction.totalAmount ?? transaction.totalPrice ?? transaction.total ?? transaction.price ?? 0) || 0,
    invitedToName: String(transaction.invitedToName ?? transaction.invited_name ?? ''),
    invitedContact: String(transaction.invitedContact ?? transaction.invited_contact ?? ''),
    status: status.includes('redeem') ? 'Redeemed' : 'Booked',
    ticketType: ticketTypeFrom(transaction),
  };
}

function normalizeTransactionsPayload(payload: unknown): TicketTransaction[] {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const record = payload as Record<string, unknown>;
  const list = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.items)
      ? record.items
      : Array.isArray(record.transactions)
        ? record.transactions
        : Array.isArray(record.result)
          ? record.result
          : Array.isArray(payload)
            ? payload
            : [];

  return (list as Record<string, unknown>[]).map((entry) => mapApiTransactionToTicket(entry));
}

function PercentBar({ percent, color }: { percent: number; color: string }) {
  const clamped = Math.min(100, Math.max(0, percent || 0));
  return (
    <div style={{ marginTop: '0.5rem' }}>
      <div style={{ height: '4px', background: '#E2E8F0', borderRadius: '99px', overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: `${clamped}%`,
          background: color,
          borderRadius: '99px',
          transition: 'width 0.6s ease',
        }} />
      </div>
    </div>
  );
}

export default function EventManagement() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<TicketTransaction[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [assignment, setAssignment] = useState<{ companyId: string; branchId: string; branchCode?: string } | null>(null);
  const [filterType, setFilterType] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterEvent, setFilterEvent] = useState<string>('All');
  const [filterOrganizer, setFilterOrganizer] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [filterPayment, setFilterPayment] = useState<string>('All');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [selectedTicket, setSelectedTicket] = useState<TicketTransaction | null>(null);
  const [compactTicketDetails, setCompactTicketDetails] = useState(false);
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [scanValue, setScanValue] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanNotice, setScanNotice] = useState('');
  const [scanOutcome, setScanOutcome] = useState<{
    type: 'success' | 'redeem-success' | 'wrong-company' | 'not-found' | 'redeemed';
    message: string;
    ticket?: TicketTransaction;
  } | null>(null);
  const [redemptionError, setRedemptionError] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [isLookupLoading, setIsLookupLoading] = useState(false);
  const [manualLookupTickets, setManualLookupTickets] = useState<TicketTransaction[]>([]);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('environment');
  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerControlsRef = useRef<{ stop: () => void } | null>(null);
  const activeScanRequestRef = useRef<AbortController | null>(null);
  const scanAttemptIdRef = useRef(0);
  const lastScannedQrRef = useRef('');
  const missedQrFramesRef = useRef(0);
  const scannerSessionRef = useRef(0);
  const scannerOpenRef = useRef(false);
  const cameraStartingRef = useRef(false);
  const scanStateRef = useRef<'idle' | 'validating' | 'choosing-ticket' | 'awaiting-confirmation' | 'redeeming'>('idle');
  const pendingTicketRef = useRef<TicketTransaction | null>(null);
  const redeemInFlightRef = useRef(false);
  const transactionsRef = useRef<TicketTransaction[]>([]);

  useEffect(() => {
    async function loadDashboard() {
      const data = new URLSearchParams(window.location.search).get('data');
      const sessionResponse = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!sessionResponse.ok) {
        router.replace(data ? `/login?data=${encodeURIComponent(data)}` : '/login');
        return;
      }

      const session = await sessionResponse.json();
      const companyId = String(session.companyId ?? '');
      const branchId = String(session.branchId ?? session.branchCode ?? '');
      if (!companyId || !branchId) {
        setError(true);
        setLoading(false);
        return;
      }

      setAssignment({ companyId, branchId, branchCode: String(session.branchCode ?? '') });

      async function fetchTransactions() {
      try {
        const res = await fetch(`/api/event/get_saved_event_txns?t=${Date.now()}`);
        const payload = await res.json();

        const isSuccessfulResponse =
          (payload && typeof payload === 'object' && 'success' in payload && payload.success === true) ||
          (payload && typeof payload === 'object' && 'isSuccessful' in payload && payload.isSuccessful === true);

        if (!res.ok || !payload || typeof payload !== 'object' || !isSuccessfulResponse) {
          throw new Error(
            payload && typeof payload === 'object' && 'error' in payload
              ? String(payload.error)
              : 'Unable to retrieve transactions. Please try again.'
          );
        }

        const nextTransactions = normalizeTransactionsPayload(payload);
        const nextSummary =
          payload && typeof payload === 'object' && 'summary' in payload && payload.summary && typeof payload.summary === 'object'
            ? (payload.summary as Summary)
            : buildSummaryFromTransactions(nextTransactions);

        setTransactions(nextTransactions);
        setSummary(nextSummary);
        transactionsRef.current = nextTransactions;
        setError(false);
      } catch (err) {
        console.error('Failed to fetch transactions:', err);
        transactionsRef.current = [];
        setTransactions([]);
        setSummary(null);
        setError(true);
      } finally {
        setLoading(false);
      }
    }
      await fetchTransactions();
    }

    loadDashboard();
  }, [router]);

  const formatDateTime = (dateString: string) =>
    new Date(dateString).toLocaleString('en-US', {
      month: 'numeric', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
    });

  const formatDateTimeSplit = (dateString: string) => {
    const d = new Date(dateString);
    const datePart = d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
    const timePart = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    return (
      <span className="datetime-cell">
        <span className="date-part">{datePart}</span>
        <span className="time-part">{timePart}</span>
      </span>
    );
  };

  const getTicketBadge = (type: string) => {
    const normalizedType = type.toLowerCase();
    const cls = normalizedType === 'regular'
      ? 'badge-regular'
      : normalizedType === 'vip'
        ? 'badge-vip'
        : normalizedType === 'vvip'
          ? 'badge-vvip'
          : 'badge-other';
    return <span className={`badge ${cls}`}>{type}</span>;
  };

  const getStatusBadge = (status: string) => {
    const cls = status === 'Redeemed' ? 'badge-redeemed' : 'badge-booked';
    return <span className={`badge ${cls}`}>{status}</span>;
  };

  // Derived unique options for dropdowns
  const uniqueEvents = Array.from(new Set(transactions.map(t => t.eventName))).sort();
  const uniqueOrganizers = Array.from(new Set(transactions.map(t => t.eventOrganizer))).sort();
  const uniquePayments = Array.from(new Set(transactions.map(t => t.paymentMethod))).sort();

  const normalizeVoucherLookup = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      return '';
    }

    const compact = trimmed
      .replace(/\s+/g, '')
      .replace(/[-()]/g, '')
      .replace(/^\+/, '');

    const candidates = [
      compact,
      trimmed.replace(/^[^A-Za-z0-9+]+|[^A-Za-z0-9+]+$/g, ''),
      trimmed.replace(/^.*?(?:ticket(?:[_\s-]?holder)?(?:[_\s-]?phone)?|phone|contact)[\s:=]+/i, ''),
    ];

    return candidates
      .map((candidate) => candidate.replace(/^['\"]+|['\"]+$/g, '').trim())
      .find((candidate) => candidate.length > 0 && /[0-9]/.test(candidate)) ?? '';
  };

  const ticketMatchesValue = (ticket: TicketTransaction, normalized: string) => {
    const ticketHolderPhoneMatch = normalizeVoucherLookup(ticket.ticketHolderPhone) === normalized;
    const customerContactMatch = normalizeVoucherLookup(ticket.customerContact) === normalized;
    const paymentPhoneMatch = normalizeVoucherLookup(ticket.paymentPhone) === normalized;
    const idMatch = ticket.id.toLowerCase() === normalized.toLowerCase();
    const voucherMatch = ticket.voucherCode.toLowerCase() === normalized.toLowerCase();
    return ticketHolderPhoneMatch || customerContactMatch || paymentPhoneMatch || idMatch || voucherMatch;
  };

  const lookupTicketsByValue = (value: string) => {
    const normalized = normalizeVoucherLookup(value);
    if (!normalized) {
      return [];
    }

    return transactions.filter((ticket) => ticketMatchesValue(ticket, normalized));
  };

  const openTicketDetails = (ticket: TicketTransaction, compact = false) => {
    if (compact) {
      pendingTicketRef.current = ticket;
      scanStateRef.current = 'awaiting-confirmation';
    }
    setSelectedTicket(ticket);
    setCompactTicketDetails(compact);
    setRedemptionError('');
  };

  const openPhoneLookupTicket = (ticket: TicketTransaction) => {
    const ticketWithAssignment = assignment
      ? {
          ...ticket,
          redemptionCompanyId: assignment.companyId,
          redemptionBranchId: assignment.branchCode || assignment.branchId,
        }
      : ticket;
    openTicketDetails(ticketWithAssignment, true);
  };

  const closeTicketDetails = () => {
    if (redeemInFlightRef.current) return;
    if (pendingTicketRef.current) {
      pendingTicketRef.current = null;
      if (scanStateRef.current === 'awaiting-confirmation') {
        scanStateRef.current = 'idle';
      }
    }
    setSelectedTicket(null);
    setCompactTicketDetails(false);
    setRedemptionError('');
  };

  const stopCamera = () => {
    if (scannerControlsRef.current) {
      try {
        scannerControlsRef.current.stop();
      } catch (error) {
        console.warn('Could not stop camera scanner cleanly:', error);
      }
      scannerControlsRef.current = null;
    }

    BrowserQRCodeReader.releaseAllStreams();

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    setCameraReady(false);
  };

  const closeScanModal = () => {
    scannerOpenRef.current = false;
    scannerSessionRef.current += 1;
    scanAttemptIdRef.current += 1;
    activeScanRequestRef.current?.abort();
    activeScanRequestRef.current = null;
    lastScannedQrRef.current = '';
    missedQrFramesRef.current = 0;
    scanStateRef.current = 'idle';
    pendingTicketRef.current = null;
    setIsScanOpen(false);
    setScanValue('');
    setScanError('');
    setScanNotice('');
    setScanOutcome(null);
    setManualLookupTickets([]);
    setIsLookupLoading(false);
    stopCamera();
  };

  const resolveTicketFromCode = (value: string) => {
    if (scanStateRef.current !== 'idle') return false;
    scanStateRef.current = 'validating';
    setIsLookupLoading(true);
    setScanError('');
    setScanNotice('');

    const matches = lookupTicketsByValue(value);
    if (!value || !normalizeVoucherLookup(value)) {
      setScanError('Enter or scan a valid ticket holder phone number.');
      setIsLookupLoading(false);
      scanStateRef.current = 'idle';
      return false;
    }

    if (matches.length === 0) {
      setManualLookupTickets([]);
      setScanError('No ticket was found for that phone number.');
      setIsLookupLoading(false);
      scanStateRef.current = 'idle';
      return false;
    }

    if (matches.length === 1) {
      const ticket = matches[0];
      setManualLookupTickets([]);
      openPhoneLookupTicket(ticket);
      setScanValue('');
      setIsLookupLoading(false);
      return true;
    }

    setManualLookupTickets(matches);
    scanStateRef.current = 'choosing-ticket';
    setScanValue('');
    setIsLookupLoading(false);
    return true;
  };

  const handleScannedQr = async (cipherText: string) => {
    const rawQr = cipherText.trim();
    if (!rawQr) {
      setScanError('The QR code does not contain readable text. Please try again.');
      return;
    }

    if (
      scanStateRef.current !== 'idle' ||
      activeScanRequestRef.current ||
      lastScannedQrRef.current === rawQr
    ) {
      return;
    }

    lastScannedQrRef.current = rawQr;
    missedQrFramesRef.current = 0;
    scanStateRef.current = 'validating';
    setScanOutcome(null);
    const attemptId = ++scanAttemptIdRef.current;
    const controller = new AbortController();
    activeScanRequestRef.current = controller;
    setIsLookupLoading(true);
    setScanError('');
    setScanNotice('');

    try {
      const password = PUBLIC_QR_DECRYPTION_PASSWORD;
      if (!password) {
        setScanError('QR decryption is not configured.');
        return;
      }

      const decrypted = await decryptQrFields(rawQr, password);

      if (attemptId !== scanAttemptIdRef.current) {
        return;
      }

      if (decrypted.companyId !== assignment?.companyId) {
        setScanOutcome({ type: 'wrong-company', message: 'Different company' });
        setScanError('This ticket belongs to a different company.');
        return;
      }
      if (!assignment || (decrypted.branchId !== assignment.branchId && decrypted.branchId !== assignment.branchCode)) {
        setScanOutcome({ type: 'wrong-company', message: 'Different branch' });
        setScanError('This ticket belongs to a different branch in the same company.');
        return;
      }

      const ticket = transactionsRef.current.find((candidate) =>
        (candidate.voucherId || candidate.id).toLowerCase() === decrypted.voucherId.toLowerCase()
      );
      if (!ticket) {
        setScanOutcome({ type: 'not-found', message: 'Ticket not found' });
        setScanError('No matching ticket is loaded. Refresh the ticket list and try again.');
        return;
      }

      const scannedTicket = {
        ...ticket,
        qrCipherText: rawQr,
        qrCompanyId: decrypted.companyId,
        qrBranchId: decrypted.branchId,
      };

      if (ticket.status === 'Redeemed') {
        setScanOutcome({ type: 'redeemed', message: 'Already redeemed', ticket: scannedTicket });
        setScanError('This ticket has already been redeemed.');
        return;
      }

      setScanOutcome({ type: 'success', message: 'Ready to redeem', ticket: scannedTicket });
      setScanValue('');
      setScanError('');
      setScanNotice('');
    } catch (error) {
      if (attemptId === scanAttemptIdRef.current && !(error instanceof DOMException && error.name === 'AbortError')) {
        const message = error instanceof Error ? error.message : 'Could not decrypt the QR code.';
        setScanError(message);
      }
    } finally {
      if (attemptId === scanAttemptIdRef.current) {
        activeScanRequestRef.current = null;
        setIsLookupLoading(false);
        if (scanStateRef.current === 'validating') {
          scanStateRef.current = 'idle';
        }
      }
    }
  };

  const startCameraScan = async (preferredFacingMode: 'user' | 'environment' = cameraFacingMode) => {
    if (!scannerOpenRef.current || scannerControlsRef.current || cameraStartingRef.current) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('This browser does not support camera scanning. Please use the phone lookup instead.');
      setCameraReady(false);
      return;
    }

    cameraStartingRef.current = true;
    const sessionId = scannerSessionRef.current;

    try {
      const devices = await BrowserQRCodeReader.listVideoInputDevices();
      setAvailableCameras(devices);

      if (!scannerOpenRef.current || sessionId !== scannerSessionRef.current) return;

      if (devices.length === 0) {
        setScanError('No camera is available on this device. Please enter the ticket holder phone manually.');
        setCameraReady(false);
        return;
      }

      const reader = new BrowserQRCodeReader();
      const controls = await reader.decodeFromConstraints(
        {
          video: {
            facingMode: { ideal: preferredFacingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        videoRef.current ?? undefined,
        (result, error) => {
          if (result) {
            missedQrFramesRef.current = 0;
            const qrText = result.getText().trim();
            if (qrText && qrText !== lastScannedQrRef.current) {
              void handleScannedQr(qrText);
            }
          } else if (error?.name === 'NotFoundException') {
            missedQrFramesRef.current += 1;
            if (missedQrFramesRef.current >= 8) {
              if (lastScannedQrRef.current) {
                setScanOutcome(null);
                setScanError('');
              }
              if (scanStateRef.current === 'idle') {
                lastScannedQrRef.current = '';
              }
              missedQrFramesRef.current = 0;
            }
          }

          if (error && !(error.name === 'NotFoundException')) {
            console.warn('QR scan warning:', error);
          }
        },
      );

      if (!scannerOpenRef.current || sessionId !== scannerSessionRef.current) {
        controls.stop();
        return;
      }

      scannerControlsRef.current = controls;
      setCameraReady(true);
      setScanError('');
    } catch (error) {
      if (sessionId === scannerSessionRef.current && scannerOpenRef.current) {
        console.error('Camera access error:', error);
        setScanError('Camera access was denied or is unavailable. Please allow camera permission or use the manual phone lookup instead.');
        setCameraReady(false);
      }
    } finally {
      cameraStartingRef.current = false;
      if (
        scannerOpenRef.current &&
        sessionId !== scannerSessionRef.current &&
        !scannerControlsRef.current
      ) {
        void startCameraScan();
      }
    }
  };

  const switchCamera = async () => {
    if (availableCameras.length <= 1) {
      setScanError('Only one camera is available on this device.');
      return;
    }

    const nextFacingMode = cameraFacingMode === 'environment' ? 'user' : 'environment';
    setCameraFacingMode(nextFacingMode);
    scannerSessionRef.current += 1;
    stopCamera();
    setScanError('');
    setCameraReady(false);
    void startCameraScan(nextFacingMode);
  };

  const handleRedeem = async (ticket: TicketTransaction) => {
    if (redeemInFlightRef.current) return;

    const redemptionAssignment = getRedemptionAssignment(ticket);
    if (!redemptionAssignment) {
      setRedemptionError('Scan the ticket QR code or look up the ticket holder phone before redeeming.');
      return;
    }

    if (!assignment) {
      setRedemptionError('The authenticated company or branch assignment is unavailable.');
      return;
    }

    redeemInFlightRef.current = true;
    scanStateRef.current = 'redeeming';
    setIsRedeeming(true);
    setRedemptionError('');

    try {
      const res = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voucherId: ticket.voucherId || ticket.id,
          companyId: redemptionAssignment.companyId,
          branchId: redemptionAssignment.branchId,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      const result = isJson ? await res.json() : { success: false, error: 'Unexpected server response.' };

      if (!res.ok && !result.success) {
        const fallbackText = isJson ? String(result.error || 'Unknown error') : await res.text();
        console.error('Redemption failed:', fallbackText);
        setRedemptionError(String(fallbackText || 'Unable to redeem ticket. Please try again.'));
        return;
      }

      if (result.success) {
        const updatedTransactions = transactionsRef.current.map((transaction) =>
          transaction.id === ticket.id ? { ...transaction, status: 'Redeemed' as const } : transaction
        );
        transactionsRef.current = updatedTransactions;
        setTransactions(updatedTransactions);
        setScanOutcome((current) => {
          const currentTicket = current?.ticket;
          if (!currentTicket || currentTicket.id !== ticket.id) return current;
          return {
            type: 'redeem-success',
            message: 'Successfully redeemed',
            ticket: { ...currentTicket, status: 'Redeemed' },
          };
        });
        pendingTicketRef.current = null;
        scanStateRef.current = 'idle';
        setSelectedTicket(null);
        setCompactTicketDetails(false);
        setRedemptionError('');
        setScanError('');
        setScanNotice('');
      } else {
        console.error('Redemption failed:', result.error);
        setRedemptionError(result.error || 'Unable to redeem ticket. Please try again.');
      }
    } catch (err) {
      console.error('Redemption error:', err);
      setRedemptionError('Unable to reach the redemption service. The ticket was not marked as redeemed.');
    } finally {
      redeemInFlightRef.current = false;
      setIsRedeeming(false);
      if (scanStateRef.current === 'redeeming') {
        scanStateRef.current = selectedTicket ? 'awaiting-confirmation' : 'idle';
      }
    }
  };

  useEffect(() => {
    return () => {
      scannerOpenRef.current = false;
      scannerSessionRef.current += 1;
      activeScanRequestRef.current?.abort();
      stopCamera();
    };
  }, []);

  const openScanModal = () => {
    scannerOpenRef.current = true;
    scannerSessionRef.current += 1;
    scanAttemptIdRef.current += 1;
    activeScanRequestRef.current?.abort();
    activeScanRequestRef.current = null;
    lastScannedQrRef.current = '';
    missedQrFramesRef.current = 0;
    scanStateRef.current = 'idle';
    pendingTicketRef.current = null;
    setScanValue('');
    setScanError('');
    setScanNotice('');
    setScanOutcome(null);
    setIsScanOpen(true);
    window.requestAnimationFrame(() => {
      void startCameraScan();
    });
  };

  const filtered = transactions
    .filter(t => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q ||
        t.customerName.toLowerCase().includes(q) ||
        t.voucherCode.toLowerCase().includes(q) ||
        t.paymentPhone.toLowerCase().includes(q) ||
        t.customerContact.toLowerCase().includes(q) ||
        t.eventOrganizer.toLowerCase().includes(q);
      const matchType      = filterType      === 'All' || t.ticketType      === filterType;
      const matchEvent     = filterEvent     === 'All' || t.eventName       === filterEvent;
      const matchOrganizer = filterOrganizer === 'All' || t.eventOrganizer  === filterOrganizer;
      const matchStatus    = filterStatus    === 'All' || t.status          === filterStatus;
      const matchPayment   = filterPayment   === 'All' || t.paymentMethod  === filterPayment;
      const txDate = new Date(t.bookingDateTime);
      const matchFrom = !filterDateFrom || txDate >= new Date(filterDateFrom);
      const matchTo   = !filterDateTo   || txDate <= new Date(filterDateTo + 'T23:59:59');
      return matchSearch && matchType && matchEvent && matchOrganizer && matchStatus && matchPayment && matchFrom && matchTo;
    })
    .sort((first, second) => {
      const firstBookingTime = Date.parse(first.bookingDateTime) || 0;
      const secondBookingTime = Date.parse(second.bookingDateTime) || 0;
      return secondBookingTime - firstBookingTime;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const visiblePage = Math.min(currentPage, totalPages);
  const startIndex = (visiblePage - 1) * itemsPerPage;
  const paginated = filtered.slice(startIndex, startIndex + itemsPerPage);

  const hasActiveFilters = !!(searchQuery || filterType !== 'All' || filterEvent !== 'All' || filterOrganizer !== 'All' || filterStatus !== 'All' || filterPayment !== 'All' || filterDateFrom || filterDateTo);

  function exportTransactions() {
    const rows = [
      ['Customer Name', 'Contact', 'Voucher', 'Booking Date & Time', 'Event', 'Event Organizer', 'Ticket Type', 'Event Date', 'Quantity', 'Total', 'Invited Name', 'Invited Contact', 'Status'],
      ...filtered.map((ticket) => [
        ticket.customerName,
        ticket.customerContact,
        ticket.voucherCode,
        ticket.bookingDateTime,
        ticket.eventName,
        ticket.eventOrganizer,
        ticket.ticketType,
        ticket.eventDateTime,
        String(ticket.quantity),
        String(ticket.totalPrice),
        ticket.invitedToName,
        ticket.invitedContact,
        ticket.status,
      ]),
    ];
    const csv = rows.map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'event-transactions.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const clearAllFilters = () => {
    setSearchQuery('');
    setFilterType('All');
    setFilterEvent('All');
    setFilterOrganizer('All');
    setFilterStatus('All');
    setFilterPayment('All');
    setFilterDateFrom('');
    setFilterDateTo('');
  };

  if (loading) {
    return null;
  }

  return (
    <>
      {isScanOpen && (
        <div className="modal-overlay" onClick={closeScanModal}>
          <div className="modal-panel" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-header scan-modal-header">
              <div className="scan-modal-heading">
                <h2 className="modal-title">Scan Ticket QR</h2>
                <p className="scan-instructions scan-modal-instructions">Point at the QR code.</p>
              </div>
              <button type="button" className="modal-close scan-modal-close" onClick={closeScanModal} aria-label="Close scan modal">Close</button>
            </div>

            <div className="modal-body">
              <div className={`scan-camera-shell${scanOutcome ? ` scan-camera-shell-${scanOutcome.type}` : scanError ? ' scan-camera-shell-error' : ''}`}>
                <div className="scan-status-bar">
                  <span className="scan-status-icon" aria-hidden="true" />
                  {isLookupLoading ? 'Looking up ticket...' : cameraReady ? 'Scanning...' : 'Camera unavailable'}
                  <button type="button" className="scan-camera-toggle" onClick={switchCamera} disabled={availableCameras.length <= 1 || isLookupLoading}>
                    {cameraFacingMode === 'environment' ? 'Use Front Camera' : 'Use Rear Camera'}
                  </button>
                </div>

                <video ref={videoRef} className="scan-video" muted playsInline autoPlay />
                <div className="scan-overlay" aria-hidden="true">
                  <div className="scan-frame">
                    <span className="scan-corner scan-corner-top-left" />
                    <span className="scan-corner scan-corner-top-right" />
                    <span className="scan-corner scan-corner-bottom-left" />
                    <span className="scan-corner scan-corner-bottom-right" />
                    {(scanOutcome || scanError) && (
                      <span className={`scan-outcome-icon${scanOutcome?.type === 'redeem-success' ? ' scan-outcome-icon-success' : ''}`}>
                        {scanOutcome?.type === 'success' || scanOutcome?.type === 'redeem-success' ? (
                          <svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>
                        ) : scanOutcome?.type === 'redeemed' ? (
                          <svg viewBox="0 0 24 24"><path d="M10 3.5 2.7 17a2 2 0 0 0 1.8 3h15a2 2 0 0 0 1.8-3L14 3.5a2.3 2.3 0 0 0-4 0Z" /><path d="M12 9v4m0 3h.01" /></svg>
                        ) : (
                          <svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
                        )}
                        {scanOutcome?.type === 'redeem-success' && <span className="scan-outcome-label">Successfully redeemed</span>}
                      </span>
                    )}
                  </div>
                </div>
                {!cameraReady && (
                  <div className="scan-placeholder">
                    Camera preview unavailable. Enter the ticket holder phone manually.
                  </div>
                )}
              </div>

              {scanOutcome?.ticket ? (
                <div className={`scan-ticket-result scan-ticket-result-${scanOutcome.type}`}>
                  <div className="scan-ticket-actions">
                    <button
                      type="button"
                      className="scan-ticket-redeem"
                      disabled={scanOutcome.ticket.status === 'Redeemed' || isRedeeming}
                      onClick={() => handleRedeem(scanOutcome.ticket!)}
                    >
                      {isRedeeming ? 'Redeeming...' : scanOutcome.ticket.status === 'Redeemed' ? 'Already redeemed' : 'Redeem'}
                    </button>
                    <button
                      type="button"
                      className="scan-ticket-details"
                      onClick={() => openTicketDetails(scanOutcome.ticket!, true)}
                    >
                      Details
                    </button>
                  </div>
                  <div className="scan-ticket-summary">
                    <span>{scanOutcome.ticket.voucherCode}</span>
                    <strong>{scanOutcome.ticket.ticketType} ({scanOutcome.ticket.quantity})</strong>
                  </div>
                </div>
              ) : scanOutcome && (
                <div className={`scan-outcome-bar scan-outcome-bar-${scanOutcome.type}`} role="status" aria-live="polite">
                  <span className="scan-outcome-bar-icon" aria-hidden="true">
                    {scanOutcome.type === 'success' ? '✓' : scanOutcome.type === 'redeemed' ? '↻' : '×'}
                  </span>
                  <span>{scanOutcome.message}</span>
                </div>
              )}

              {redemptionError && !selectedTicket && (
                <div className="scan-feedback scan-feedback-error" role="alert">
                  <span>{redemptionError}</span>
                  <button type="button" onClick={() => setRedemptionError('')}>Dismiss</button>
                </div>
              )}

              {isLookupLoading && <p className="scan-instructions" role="status" aria-live="polite">Decrypting QR code and retrieving ticket...</p>}

              <label className="filter-label block text-left">Ticket Holder Phone</label>
              <div className="scan-phone-entry">
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={scanValue}
                  onChange={event => {
                    if (scanStateRef.current === 'choosing-ticket') {
                      scanStateRef.current = 'idle';
                    }
                    setScanValue(event.target.value);
                    setManualLookupTickets([]);
                    setScanError('');
                    setScanNotice('');
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      resolveTicketFromCode(scanValue);
                    }
                  }}
                  placeholder="Enter phone number or scanned QR value"
                  className="filter-search scan-phone-input"
                />
                <button type="button" className="btn btn-redeem" onClick={() => resolveTicketFromCode(scanValue)} disabled={isLookupLoading}>
                  {isLookupLoading ? 'Opening...' : 'Open'}
                </button>
              </div>

              {scanError && (
                <div className="scan-feedback scan-feedback-error" role="alert">
                  <span>{scanError}</span>
                  <button type="button" onClick={() => setScanError('')}>Dismiss</button>
                </div>
              )}

              {scanNotice && (
                <div className="scan-feedback scan-feedback-success" role="status">
                  <span>{scanNotice}</span>
                  <button type="button" onClick={() => setScanNotice('')}>Dismiss</button>
                </div>
              )}

              {manualLookupTickets.length > 0 && (
                <div className="manual-ticket-results" role="region" aria-label="Matching tickets">
                  <div className="manual-ticket-results-heading">
                    <span>{manualLookupTickets.length} ticket{manualLookupTickets.length === 1 ? '' : 's'} found</span>
                  </div>
                  {manualLookupTickets.map(ticket => (
                    <button
                      type="button"
                      className="manual-ticket-result"
                      key={ticket.id}
                      onClick={() => {
                        setManualLookupTickets([]);
                        openPhoneLookupTicket(ticket);
                      }}
                    >
                      <span className="manual-ticket-result-main">
                        <strong>{ticket.eventName}</strong>
                        <span>{ticket.ticketType} · {ticket.voucherCode}</span>
                        <span>{ticket.paymentReference || '—'}</span>
                      </span>
                      <span className={`manual-ticket-status ${ticket.status === 'Redeemed' ? 'redeemed' : 'booked'}`}>
                        {ticket.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <section className="mobile-scanner-home" aria-label="Ticket scanner home">
        <div className="mobile-scanner-home-content">
          <h2 className="mobile-event-title">Event Management</h2>
          <div className="mobile-scanner-art" aria-hidden="true">
            <svg viewBox="0 0 120 120" fill="none">
              <path d="M22 43V28a6 6 0 0 1 6-6h15M77 22h15a6 6 0 0 1 6 6v15M98 77v15a6 6 0 0 1-6 6H77M43 98H28a6 6 0 0 1-6-6V77" />
              <rect x="39" y="39" width="17" height="17" rx="1" />
              <rect x="44" y="44" width="7" height="7" />
              <rect x="64" y="39" width="17" height="17" rx="1" />
              <rect x="69" y="44" width="7" height="7" />
              <rect x="39" y="64" width="17" height="17" rx="1" />
              <rect x="44" y="69" width="7" height="7" />
              <path d="M65 64h6v6h-6zm11 0h5v5h-5zm-11 11h5v5h-5zm11 0h5v5h-5zm-5-6h5v6h-5zm11 6h5v5h-5z" />
            </svg>
          </div>
          <h1>Scan <span>QR Code</span></h1>
          <p>Scan a ticket QR code to verify and redeem.</p>
          <button type="button" className="mobile-start-scanning" onClick={openScanModal}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M8 8h8v8H8z" />
            </svg>
            <span>Start Scanning</span>
          </button>
        </div>
      </section>

      <div className="event-dashboard event-booking-page">
      {/* HEADER */}
      <header className="header animate-fade-in delay-1">
        <div>
          <h1>Event <span>Management</span></h1>
          <p>Real-time overview of ticket sales and revenue.</p>
        </div>
        <div className="event-header-actions">
          {/* <div className="logo-container">
            <Image src="/logo.png" alt="Event Logo" width={170} height={60} className="logo-image h-auto w-auto" />
          </div> */}
          <button type="button" className="transactions-export-button" onClick={exportTransactions} disabled={error || filtered.length === 0}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4" /><path d="M5 15v4h14v-4" /></svg>
            Export
          </button>
        </div>
      </header>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-muted)' }}>
          Loading ticket sales data...
        </div>
      ) : error ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--danger)' }}>
          Unable to retrieve transactions. Please try again.
        </div>
      ) : transactions.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-muted)' }}>
          No transactions found for this event.
        </div>
      ) : summary ? (
        <>
          {/* SUMMARY CARDS */}
          <div className="stats-grid animate-fade-in delay-2">
            <div className="stat-card glass-panel">
              <div className="stat-card-heading">
                <div className="stat-title">Total Revenue</div>
                <span className="stat-icon stat-icon-revenue" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 10h18m-5 4h2" /></svg></span>
              </div>
              <div className="stat-value highlight">
                {summary.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
              </div>
            </div>

            <div className="stat-card glass-panel">
              <div className="stat-card-heading">
                <div className="stat-title">Total Bookings</div>
                <span className="stat-icon stat-icon-bookings" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4m8-4v4M3 10h18" /></svg></span>
              </div>
              <div className="stat-value">{summary.totalBookings}</div>
            </div>

            <div className="stat-card glass-panel">
              <div className="stat-card-heading">
                <div className="stat-title">Total Redeemed</div>
                <span className="stat-icon stat-icon-redeemed" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></svg></span>
              </div>
              <div className="stat-value" style={{ color: 'var(--success)' }}>{summary.totalRedeemed}</div>
              <span className="stat-sub neutral">{summary.redeemedPercent}% of bookings</span>
              <PercentBar percent={summary.redeemedPercent} color="var(--success)" />
            </div>

            <div className="stat-card glass-panel">
              <div className="stat-card-heading">
                <div className="stat-title">Not Redeemed</div>
                <span className="stat-icon stat-icon-pending" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 4h.01" /></svg></span>
              </div>
              <div className="stat-value" style={{ color: 'var(--warning)' }}>{summary.notRedeemed}</div>
              <span className="stat-sub neutral">{summary.notRedeemedPercent}% of bookings</span>
              <PercentBar percent={summary.notRedeemedPercent} color="var(--warning)" />
            </div>
          </div>

          {/* TABLE */}
          <div className="glass-panel animate-fade-in delay-3" style={{ overflow: 'visible' }}>
            {/* Table title row */}
            <div className="table-header">
              <div className="table-title">Transaction List</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-redeem flex items-center gap-2 px-3 py-2"
                  onClick={openScanModal}
                  aria-label="Scan ticket QR"
                >
                  <span aria-hidden="true">◉</span>
                  Scan QR
                </button>
              </div>
            </div>

            {/* Advanced filter bar */}
            <div className="filter-bar">
              {/* Search */}
              <div className="filter-search-wrap">
                <svg className="filter-search-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  id="filter-search"
                  className="filter-search"
                  type="text"
                  placeholder="Search by customer name, voucher code or phone..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="filter-group filter-group-type">
                <label className="filter-label" htmlFor="filter-type">Ticket Type</label>
                <select id="filter-type" className="filter-select" value={filterType} onChange={e => setFilterType(e.target.value)}>
                  <option value="All">All Ticket Types</option>
                  <option value="Regular">Regular</option>
                  <option value="VIP">VIP</option>
                  <option value="VVIP">VVIP</option>
                </select>
              </div>

              {/* Event Name */}
              <div className="filter-group filter-group-event">
                <label className="filter-label" htmlFor="filter-event">Event Name</label>
                <select id="filter-event" className="filter-select" value={filterEvent} onChange={e => setFilterEvent(e.target.value)}>
                  <option value="All">All Events</option>
                  {uniqueEvents.map(ev => <option key={ev} value={ev}>{ev}</option>)}
                </select>
              </div>

              {/* Organizer */}
              <div className="filter-group filter-group-organizer">
                <label className="filter-label" htmlFor="filter-organizer">Event Organizer</label>
                <select id="filter-organizer" className="filter-select" value={filterOrganizer} onChange={e => setFilterOrganizer(e.target.value)}>
                  <option value="All">All Organizers</option>
                  {uniqueOrganizers.map(org => <option key={org} value={org}>{org}</option>)}
                </select>
              </div>

              {/* Status */}
              <div className="filter-group filter-group-status">
                <label className="filter-label" htmlFor="filter-status">Status</label>
                <select id="filter-status" className="filter-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
                  <option value="All">All Status</option>
                  <option value="Booked">Booked</option>
                  <option value="Redeemed">Redeemed</option>
                </select>
              </div>

              {/* Payment Method */}
              <div className="filter-group filter-group-payment">
                <label className="filter-label" htmlFor="filter-payment">Payment Method</label>
                <select id="filter-payment" className="filter-select" value={filterPayment} onChange={e => setFilterPayment(e.target.value)}>
                  <option value="All">All</option>
                  {uniquePayments.map(pm => <option key={pm} value={pm}>{pm}</option>)}
                </select>
              </div>

              {/* Date Range */}
              <div className="filter-group filter-group-date-from">
                <label className="filter-label">Booking Date From</label>
                <input
                  id="filter-date-from"
                  type="date"
                  className="filter-date"
                  value={filterDateFrom}
                  onChange={e => setFilterDateFrom(e.target.value)}
                />
              </div>

              <div className="filter-group filter-group-date-to">
                <label className="filter-label">To</label>
                <input
                  id="filter-date-to"
                  type="date"
                  className="filter-date"
                  value={filterDateTo}
                  min={filterDateFrom || undefined}
                  onChange={e => setFilterDateTo(e.target.value)}
                />
              </div>

              {/* Clear Filters */}
              {hasActiveFilters && (
                <button className="btn-clear-filters" onClick={clearAllFilters}>
                  <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.95"/>
                  </svg>
                  Clear Filters
                </button>
              )}
            </div>

            <div className="table-container">
              <table>
                <colgroup>
                  <col className="col-name" />
                  <col className="col-contact" />
                  <col className="col-voucher" />
                  <col className="col-booking" />
                  <col className="col-event" />
                  <col className="col-organizer" />
                  <col className="col-tickettype" />
                  <col className="col-eventdate" />
                  <col className="col-qty" />
                  <col className="col-price" />
                  <col className="col-invname" />
                  <col className="col-invcontact" />
                  <col className="col-status" />
                  <col className="col-action" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Customer Name</th>
                    <th>Contact</th>
                    <th>Voucher</th>
                    <th>Booking Date &amp; Time</th>
                    <th>Event</th>
                    <th>Event Organizer</th>
                    <th>Ticket Type</th>
                    <th>Event Date</th>
                    <th>Qty</th>
                    <th>Total</th>
                    <th>Invited Name</th>
                    <th>Invited Contact</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={14} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                        No tickets match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    paginated.map(txn => (
                      <tr key={txn.id}>
                        <td style={{ fontWeight: 600 }}>{txn.customerName}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{txn.customerContact}</td>
                        <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{txn.voucherCode}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{formatDateTimeSplit(txn.bookingDateTime)}</td>
                        <td>{txn.eventName}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{txn.eventOrganizer}</td>
                        <td>{getTicketBadge(txn.ticketType)}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{formatDateTimeSplit(txn.eventDateTime)}</td>
                        <td style={{ textAlign: 'center' }}>{txn.quantity}</td>
                        <td style={{ fontWeight: 700 }}>{txn.totalPrice.toFixed(2)} ETB</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{txn.invitedToName || '—'}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{txn.invitedContact || '—'}</td>
                        <td>{getStatusBadge(txn.status)}</td>
                        <td>
                          <div className="action-cell">
                            <button className="btn btn-view" onClick={() => openTicketDetails(txn)}>View</button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="table-footer">
              <div className="pagination-info">
                {filtered.length === 0 ? null : (
                  <span>
                    Showing {filtered.length === 0 ? 0 : startIndex + 1}–{Math.min(filtered.length, startIndex + paginated.length)} of {filtered.length}
                  </span>
                )}
              </div>
              <div className="pagination-controls">
                <button className="btn" disabled={currentPage === 1} onClick={() => setCurrentPage(p => Math.max(1, p - 1))}>Prev</button>
                <span style={{ margin: '0 0.5rem', color: 'var(--text-secondary)' }}>{currentPage} / {totalPages}</span>
                <button className="btn" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}>Next</button>
              </div>
            </div>
          </div>
        </>
      ) : null}
      </div>

      {selectedTicket && (
        <div className="modal-overlay" onClick={() => {
          closeTicketDetails();
        }}>
          <div className={`modal-panel${compactTicketDetails ? ' booking-details-modal' : ''}`} onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="modal-header">
              <h2 className="modal-title">Booking Details</h2>
              <button className="modal-close" onClick={() => {
                closeTicketDetails();
              }} aria-label="Close" disabled={isRedeeming}>
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            {compactTicketDetails && (
              <div className="modal-status-row">
                {getStatusBadge(selectedTicket.status)}
              </div>
            )}

            {compactTicketDetails ? (
              <div className="modal-body booking-details-body">
                <div className="modal-detail-row"><span className="modal-detail-label">Customer Name</span><span className="modal-detail-value">{selectedTicket.customerName}</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Voucher Code</span><span className="modal-detail-value modal-mono">{selectedTicket.voucherCode}</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Event Name</span><span className="modal-detail-value">{selectedTicket.eventName}</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Event Date</span><span className="modal-detail-value">{formatDateTime(selectedTicket.eventDateTime)}</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Ticket Type</span><span className="modal-detail-value">{selectedTicket.ticketType}</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Quantity</span><span className="modal-detail-value">{selectedTicket.quantity}</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Total Price</span><span className="modal-detail-value modal-price">{selectedTicket.totalPrice.toFixed(2)} ETB</span></div>
                <div className="modal-detail-row"><span className="modal-detail-label">Payment Reference</span><span className="modal-detail-value modal-mono">{selectedTicket.paymentReference}</span></div>
              </div>
            ) : (
              <>
                <div className="modal-status-row">
                  {getStatusBadge(selectedTicket.status)}
                  {getTicketBadge(selectedTicket.ticketType)}
                </div>

                <div className="modal-body">
                  <div className="modal-section">
                    <div className="modal-section-title">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                      Booking Information
                    </div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Customer Name</span><span className="modal-detail-value">{selectedTicket.customerName}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Customer Contact</span><span className="modal-detail-value">{selectedTicket.customerContact}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Voucher Code</span><span className="modal-detail-value modal-mono">{selectedTicket.voucherCode}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Booking Date &amp; Time</span><span className="modal-detail-value">{formatDateTime(selectedTicket.bookingDateTime)}</span></div>
                  </div>

                  <div className="modal-section">
                    <div className="modal-section-title">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                      Event Information
                    </div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Event Name</span><span className="modal-detail-value">{selectedTicket.eventName}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Event Organizer</span><span className="modal-detail-value">{selectedTicket.eventOrganizer}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Event Date &amp; Time</span><span className="modal-detail-value">{formatDateTime(selectedTicket.eventDateTime)}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Ticket Type</span><span className="modal-detail-value">{selectedTicket.ticketType}</span></div>
                  </div>

                  <div className="modal-section">
                    <div className="modal-section-title">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
                      Payment Information
                    </div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Payment Phone</span><span className="modal-detail-value">{selectedTicket.paymentPhone}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Payment Method</span><span className="modal-detail-value">{selectedTicket.paymentMethod}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Payment Reference</span><span className="modal-detail-value modal-mono">{selectedTicket.paymentReference}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Quantity</span><span className="modal-detail-value">{selectedTicket.quantity}</span></div>
                    <div className="modal-detail-row"><span className="modal-detail-label">Total Price</span><span className="modal-detail-value modal-price">{selectedTicket.totalPrice.toFixed(2)} ETB</span></div>
                  </div>

                  {(selectedTicket.invitedToName || selectedTicket.invitedContact) && (
                    <div className="modal-section">
                      <div className="modal-section-title">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                        Invitation Information
                      </div>
                      {selectedTicket.invitedToName && <div className="modal-detail-row"><span className="modal-detail-label">Invited To Name</span><span className="modal-detail-value">{selectedTicket.invitedToName}</span></div>}
                      {selectedTicket.invitedContact && <div className="modal-detail-row"><span className="modal-detail-label">Invited Contact</span><span className="modal-detail-value">{selectedTicket.invitedContact}</span></div>}
                    </div>
                  )}
                </div>
              </>
            )}

            {redemptionError && <p className="redemption-error-message" role="alert">{redemptionError}</p>}

            {/* Footer action */}
            <div className="modal-footer">
              <button
                data-viewer-write
                className="modal-btn-redeem"
                disabled={selectedTicket.status === 'Redeemed' || !getRedemptionAssignment(selectedTicket) || isRedeeming}
                onClick={() => handleRedeem(selectedTicket)}
              >
                {isRedeeming
                  ? 'Redeeming...'
                  : selectedTicket.status === 'Redeemed'
                  ? '✓ Ticket Redeemed'
                  : getRedemptionAssignment(selectedTicket) ? 'Redeem Ticket' : 'Scan QR or Enter Phone'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
