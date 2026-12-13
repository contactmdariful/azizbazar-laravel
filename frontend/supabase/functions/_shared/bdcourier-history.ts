export type CourierStats = { success: number; cancel: number; total: number; volume?: number; rate?: number; countsAvailable?: boolean };

export const COURIER_CACHE_VERSION = 2;

const number = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(String(value).replace(/%$/, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

export function parseBdCourierHistory(data: any) {
  if (data?.status !== 'success' || !data.data || typeof data.data !== 'object') return null;
  const courierData: Record<string, CourierStats> = {};
  let totalSuccess = 0, totalCancel = 0, totalDeliveries = 0;
  for (const [key, value] of Object.entries(data.data)) {
    if (key === 'summary' || key === 'phone' || !value || typeof value !== 'object') continue;
    const courier = value as Record<string, unknown>;
    const successCount = number(courier.success_parcel ?? courier.success ?? courier.delivered);
    const cancelCount = number(courier.cancelled_parcel ?? courier.cancel ?? courier.cancelled);
    const success = successCount ?? 0, cancel = cancelCount ?? 0;
    const total = success + cancel;
    const volume = number(courier.total_parcel ?? courier.total);
    const rate = number(courier.success_ratio ?? courier.success_rate);
    const stats: CourierStats = { success, cancel, total };
    if (volume !== undefined) stats.volume = volume;
    if (rate !== undefined && rate <= 100) stats.rate = rate;
    if ((successCount === undefined && cancelCount === undefined) || (total === 0 && (rate ?? 0) > 0)) stats.countsAvailable = false;
    courierData[String(courier.name || key).toLowerCase()] = stats;
    totalSuccess += success; totalCancel += cancel; totalDeliveries += total;
  }
  if (!Object.keys(courierData).length) return null;
  const reportedRate = number(data.success_ratio ?? data.data.summary?.success_ratio ?? data.data.summary?.success_rate);
  return { courierData, totalSuccess, totalCancel, totalDeliveries,
    rating: reportedRate !== undefined && reportedRate <= 100 ? reportedRate : totalDeliveries > 0 ? totalSuccess / totalDeliveries * 100 : null };
}

export type BdCourierFailure = { limitReached: boolean; status: number; message: string };

/** True when BD Courier refused because the account's search quota is used up. */
export function isBdCourierLimit(status: number, message: string) {
  return status === 429 || /limit/i.test(message);
}

export async function checkBdCourierHistory(apiKey: string, phone: string, baseUrl = 'https://api.bdcourier.com') {
  return (await checkBdCourierHistoryDetailed(apiKey, phone, baseUrl)).result;
}

export async function checkBdCourierHistoryDetailed(apiKey: string, phone: string, baseUrl = 'https://api.bdcourier.com'): Promise<{ result: ReturnType<typeof parseBdCourierHistory>; failure?: BdCourierFailure }> {
  const digits = phone.replace(/\D/g, '');
  const formattedPhone = digits.startsWith('880') ? '0' + digits.slice(3) : digits.startsWith('0') ? digits : '0' + digits;
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/courier-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ phone: formattedPhone }),
    });
    const raw = await response.text();
    let data: any = null;
    try { data = JSON.parse(raw); } catch { /* non-JSON */ }
    if (!response.ok || !data || data.status !== 'success' || !data.data || typeof data.data !== 'object') {
      const message = String(data?.message || raw.slice(0, 200) || `HTTP ${response.status}`).replace(/\s+/g, ' ').slice(0, 200);
      console.error(`bdcourier failed: HTTP ${response.status} ${message}`);
      return { result: null, failure: { status: response.status, message, limitReached: isBdCourierLimit(response.status, message) } };
    }
    return { result: parseBdCourierHistory(data) };
  } catch (error) {
    return { result: null, failure: { status: 0, message: error instanceof Error ? error.message : 'Network error', limitReached: false } };
  }
}