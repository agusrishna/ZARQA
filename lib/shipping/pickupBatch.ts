export type PickupResult = { orderId: string; waybill_number: string; created?: boolean };
export type PickupIssue = { orderId: string; code: string };
export type PickupResponse = { results: PickupResult[]; issues?: PickupIssue[] };

export type PickupBatchOutcome = {
  requested: number;
  results: PickupResult[];
  issues: PickupIssue[];
  unconfirmed: string[];
  notAttempted: string[];
  interrupted: boolean;
};

export async function processPickupBatch(
  orderIds: string[],
  send: (ids: string[]) => Promise<PickupResponse>,
): Promise<PickupBatchOutcome> {
  const outcome: PickupBatchOutcome = {
    requested: orderIds.length, results: [], issues: [],
    unconfirmed: [], notAttempted: [], interrupted: false,
  };
  for (let start = 0; start < orderIds.length; start += 3) {
    const chunk = orderIds.slice(start, start + 3);
    let data: PickupResponse;
    try {
      data = await send(chunk);
    } catch {
      // The request may have reached the provider. Never retry automatically.
      outcome.unconfirmed.push(...chunk);
      outcome.notAttempted.push(...orderIds.slice(start + chunk.length));
      outcome.interrupted = true;
      break;
    }
    const expected = new Set(chunk);
    const results = data.results.filter((item) => expected.has(item.orderId));
    const issues = (data.issues ?? []).filter((item) => expected.has(item.orderId));
    outcome.results.push(...results);
    outcome.issues.push(...issues);
    const reported = new Set([...results, ...issues].map((item) => item.orderId));
    outcome.unconfirmed.push(...chunk.filter((id) => !reported.has(id)));
  }
  return outcome;
}
