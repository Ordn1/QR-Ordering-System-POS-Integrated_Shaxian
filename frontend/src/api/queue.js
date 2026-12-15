import { api } from './client';

export const listQueue = () => api.get('/queue');

export const advanceStatus = (txnId, status) =>
  api.patch(`/queue/${txnId}/status`, { status });

export const settlePayment = (txnId, settlement) =>
  api.post(`/queue/${txnId}/payment`, settlement);

export const latestOrders = (sessionId) => api.get(`/orders/${sessionId}/latest`);

export const listCashierTickets = () => api.get('/queue/cashier');
export const checkDiscount = (txn, log_id, outcome) =>
  api.post(`/queue/${txn}/verification`, { log_id, outcome });
export const rejectReference = (txn, share) =>
  api.post(`/queue/${txn}/shares/${share.payment_id}/reject`,
    { method: 'merchant_qr', reference: share.merchant_reference });

export const listAssistance = () => api.get('/queue/assistance');

export const acknowledgeAssistance = (requestId) =>
  api.post(`/queue/assistance/${requestId}/acknowledge`);

export const resolveAssistance = id => api.post(`/queue/assistance/${id}/resolve`, {});
