import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type {
  BookingDTO,
  ConsentDTO,
  DiagnosisDTO,
  DeviceDTO,
  DevicePassportDTO,
  DocumentDTO,
  HomeDTO,
  LocationDTO,
  MetaDTO,
  NotificationDTO,
  OrgDetailDTO,
  OrgSummaryDTO,
  Paginated,
  PaymentDTO,
  PlanDTO,
  PriceEstimateDTO,
  ProblemCategory,
  RepairDTO,
  RepairSummaryDTO,
  ServiceMode,
  SessionDTO,
  SlotDTO,
  SubscriptionDTO,
  TicketDTO,
  TicketDetailDTO,
} from '@bottega/shared';
import { get } from './api';

/** Chiavi e letture dell'API. Tutti i dati (prezzi compresi) arrivano da qui. */

export const keys = {
  meta: ['meta'] as const,
  home: ['home'] as const,
  devices: ['devices'] as const,
  device: (id: string) => ['devices', id] as const,
  repairs: ['repairs'] as const,
  repair: (id: string) => ['repairs', id] as const,
  bookings: ['bookings'] as const,
  booking: (id: string) => ['bookings', id] as const,
  locations: ['locations'] as const,
  slots: (locationId: string, mode: ServiceMode) => ['slots', locationId, mode] as const,
  estimate: (deviceId: string, problem: ProblemCategory) => ['estimate', deviceId, problem] as const,
  plans: ['plans'] as const,
  subscriptions: ['subscriptions'] as const,
  payment: (id: string) => ['payments', id] as const,
  documents: ['documents'] as const,
  notifications: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
  tickets: ['tickets'] as const,
  ticket: (id: string) => ['tickets', id] as const,
  consents: ['consents'] as const,
  sessions: ['sessions'] as const,
  diagnoses: ['diagnoses'] as const,
  diagnosis: (id: string) => ['diagnoses', id] as const,
  orgs: ['orgs'] as const,
  org: (id: string) => ['orgs', id] as const,
};

export const useMeta = () =>
  useQuery({ queryKey: keys.meta, queryFn: () => get<MetaDTO>('/meta', { auth: false }), staleTime: 10 * 60_000 });
/** Funzioni attive sul server; con un server meno recente sono tutte attive. */
export function useFeatures(): MetaDTO['features'] {
  const meta = useMeta();
  return (
    meta.data?.features ?? { bookings: true, payments: true, supportChat: true, aiDiagnosis: true, linkRepairByCode: false, smsVerification: true }
  );
}
export const useHome = () => useQuery({ queryKey: keys.home, queryFn: () => get<HomeDTO>('/home') });
export const useDevices = () => useQuery({ queryKey: keys.devices, queryFn: () => get<DeviceDTO[]>('/devices') });
export const useDevice = (id: string) =>
  useQuery({ queryKey: keys.device(id), queryFn: () => get<DevicePassportDTO>(`/devices/${id}`) });
export const useRepairs = () => useQuery({ queryKey: keys.repairs, queryFn: () => get<RepairSummaryDTO[]>('/repairs') });
export const useRepair = (id: string) =>
  useQuery({ queryKey: keys.repair(id), queryFn: () => get<RepairDTO>(`/repairs/${id}`), refetchInterval: 60_000 });
export const useBookings = () => useQuery({ queryKey: keys.bookings, queryFn: () => get<BookingDTO[]>('/bookings') });
export const useBooking = (id: string) => useQuery({ queryKey: keys.booking(id), queryFn: () => get<BookingDTO>(`/bookings/${id}`) });
export const useLocations = () =>
  useQuery({ queryKey: keys.locations, queryFn: () => get<LocationDTO[]>('/locations'), staleTime: 10 * 60_000 });
export const useSlots = (locationId: string | null, serviceMode: ServiceMode) =>
  useQuery({
    queryKey: keys.slots(locationId ?? '', serviceMode),
    queryFn: () => get<SlotDTO[]>('/slots', { query: { locationId: locationId ?? '', serviceMode, days: 14 } }),
    enabled: !!locationId,
  });
export const useEstimate = (deviceId: string | null, problem: ProblemCategory | null) =>
  useQuery({
    queryKey: keys.estimate(deviceId ?? '', problem ?? 'other'),
    queryFn: () => get<PriceEstimateDTO>('/estimate', { query: { deviceId: deviceId ?? '', problemCategory: problem ?? 'other' } }),
    enabled: !!deviceId && !!problem,
  });
export const usePlans = () => useQuery({ queryKey: keys.plans, queryFn: () => get<PlanDTO[]>('/plans', { auth: false }) });
export const useSubscriptions = () =>
  useQuery({ queryKey: keys.subscriptions, queryFn: () => get<SubscriptionDTO[]>('/subscriptions') });
export const usePayment = (id: string | null, poll: boolean) =>
  useQuery({
    queryKey: keys.payment(id ?? ''),
    queryFn: () => get<PaymentDTO>(`/payments/${id}`),
    enabled: !!id,
    refetchInterval: poll ? 2000 : false,
  });
export const useDocuments = () => useQuery({ queryKey: keys.documents, queryFn: () => get<DocumentDTO[]>('/documents') });
export const useNotifications = () =>
  useInfiniteQuery({
    queryKey: keys.notifications,
    queryFn: ({ pageParam }) => get<Paginated<NotificationDTO>>('/notifications', { query: { cursor: pageParam ?? undefined } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
export const useUnreadCount = () =>
  useQuery({ queryKey: keys.unread, queryFn: () => get<{ count: number }>('/notifications/unread-count'), refetchInterval: 60_000 });
export const useTickets = () => useQuery({ queryKey: keys.tickets, queryFn: () => get<TicketDTO[]>('/tickets') });
export const useTicket = (id: string) =>
  useQuery({ queryKey: keys.ticket(id), queryFn: () => get<TicketDetailDTO>(`/tickets/${id}`), refetchInterval: 15_000 });
export const useConsents = () => useQuery({ queryKey: keys.consents, queryFn: () => get<ConsentDTO[]>('/me/consents') });
export const useSessions = () => useQuery({ queryKey: keys.sessions, queryFn: () => get<SessionDTO[]>('/auth/sessions') });
export const useDiagnoses = () => useQuery({ queryKey: keys.diagnoses, queryFn: () => get<DiagnosisDTO[]>('/diagnosis') });
export const useDiagnosis = (id: string) => useQuery({ queryKey: keys.diagnosis(id), queryFn: () => get<DiagnosisDTO>(`/diagnosis/${id}`) });
export const useOrgs = () => useQuery({ queryKey: keys.orgs, queryFn: () => get<OrgSummaryDTO[]>('/orgs') });
export const useOrg = (id: string) => useQuery({ queryKey: keys.org(id), queryFn: () => get<OrgDetailDTO>(`/orgs/${id}`) });
