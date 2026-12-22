import { DEFAULT_COURIERS, orderedCouriers } from '@/lib/seller/shippingSettings';

// Mirrors SERVICE_GROUPS in functions/services/shipping_settings.py and the Firestore rules.
// Codes and weight notes: https://biteship.com/en/docs/api/couriers/overview
export type ServiceGroupId = 'instant' | 'sameday' | 'nextday' | 'regular' | 'cargo';
export interface CourierService { id: string; name: string; note?: string }
export interface ServiceGroup { id: ServiceGroupId; title: string; detail: string; services: CourierService[] }

export const SERVICE_GROUPS: ServiceGroup[] = [
  { id: 'instant', title: 'Instan', detail: 'Diantar langsung oleh driver, biasanya dalam beberapa jam. Kemas pesanan begitu masuk.', services: [
    { id: 'gojek:instant', name: 'GoSend Instant' }, { id: 'grab:instant', name: 'GrabExpress Instant' },
    { id: 'lalamove:motorcycle', name: 'Lalamove Motor', note: 'Sampai 20 kg' }, { id: 'borzo:instant_bike', name: 'Borzo Motor' },
  ] },
  { id: 'sameday', title: 'Same Day', detail: 'Tiba di hari yang sama, sekitar 8 jam setelah diambil.', services: [
    { id: 'gojek:same_day', name: 'GoSend Same Day' }, { id: 'grab:same_day', name: 'GrabExpress Same Day' },
    { id: 'anteraja:same_day', name: 'AnterAja Same Day', note: 'Khusus area Jakarta' },
  ] },
  { id: 'nextday', title: 'Next Day', detail: 'Tiba besok untuk rute yang dilayani kurir.', services: [
    { id: 'jne:yes', name: 'JNE YES' }, { id: 'sicepat:best', name: 'SiCepat BEST' }, { id: 'pos:next_day', name: 'Pos Next Day' },
    { id: 'tiki:ons', name: 'TIKI ONS' }, { id: 'sap:ods', name: 'SAP ODS' },
  ] },
  { id: 'regular', title: 'Reguler', detail: 'Pengiriman biasa. Lama perjalanan tergantung tujuan.', services: [
    { id: 'anteraja:reg', name: 'AnterAja Reguler' }, { id: 'idexpress:reg', name: 'ID Express' }, { id: 'jne:reg', name: 'JNE Reguler' },
    { id: 'jnt:ez', name: 'J&T EZ' }, { id: 'lion:reg_pack', name: 'Lion Parcel Regpack' }, { id: 'ninja:standard', name: 'Ninja Xpress' },
    { id: 'pos:kilat_khusus', name: 'Pos Reguler' }, { id: 'sap:reg', name: 'SAP Reguler' }, { id: 'sicepat:reg', name: 'SiCepat REG' },
    { id: 'tiki:reg', name: 'TIKI Reguler' },
  ] },
  { id: 'cargo', title: 'Hemat dan Kargo', detail: 'Lebih murah atau untuk paket berat, dengan waktu kirim lebih lama.', services: [
    { id: 'idexpress:idtruck', name: 'ID Express Truck' }, { id: 'jne:jtr', name: 'JNE Trucking (JTR)', note: 'Minimal 10 kg' },
    { id: 'jntcargo:ft', name: 'J&T Cargo' }, { id: 'lion:big_pack', name: 'Lion Parcel Bigpack' },
    { id: 'pos:jumbo_ekonomi', name: 'Pos Jumbo Ekonomi', note: 'Paket 3 sampai 30 kg' }, { id: 'sap:cargo', name: 'SAP Cargo' },
    { id: 'sicepat:gokil', name: 'SiCepat GOKIL' }, { id: 'sicepat:halu', name: 'SiCepat HALU' }, { id: 'tiki:eko', name: 'TIKI EKO' },
  ] },
];

export const ALL_SERVICES = SERVICE_GROUPS.flatMap((group) => group.services.map((service) => service.id));
/** Priced and booked by coordinates, so they need a point for the warehouse and the buyer. */
export const ON_DEMAND = ['gojek', 'grab', 'lalamove', 'borzo'];
export const FAST_GROUPS: ServiceGroupId[] = ['instant', 'sameday'];
export const COD_GROUPS: ServiceGroupId[] = ['nextday', 'regular', 'cargo'];
export const AUTO_CALL_CHOICES = [5, 10, 15, 20, 30, 45, 60, 90, 120];

export const courierOf = (service: string) => service.split(':')[0];
export const groupOf = (courier: string, service: string) =>
  SERVICE_GROUPS.find((group) => group.services.some((s) => s.id === `${courier}:${service}`));

type Stored = Record<string, unknown> | undefined;
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : null);

/** The services on offer. Before the first per-service choice that is everything the active couriers sell. */
export function activeServices(data: Stored): string[] {
  const saved = strings(data?.services);
  if (saved) return ALL_SERVICES.filter((id) => saved.includes(id));
  const couriers = strings(data?.couriers) ?? DEFAULT_COURIERS;
  return SERVICE_GROUPS.filter((group) => !FAST_GROUPS.includes(group.id)).flatMap((group) => group.services)
    .map((service) => service.id).filter((id) => couriers.includes(courierOf(id)));
}

export function activeCodGroups(data: Stored): ServiceGroupId[] {
  const saved = strings(data?.codGroups);
  return COD_GROUPS.filter((id) => !saved || saved.includes(id));
}

export const couriersOf = (services: string[]) => orderedCouriers(services.map(courierOf));

/** The stored fields after one switch changes, or null when nothing would be left on. */
export function switchService(data: Stored, id: string, on: boolean) {
  const current = activeServices(data);
  const services = ALL_SERVICES.filter((service) => (service === id ? on : current.includes(service)));
  return services.length ? { services, couriers: couriersOf(services) } : null;
}
