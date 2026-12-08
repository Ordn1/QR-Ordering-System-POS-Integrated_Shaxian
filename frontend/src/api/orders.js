import { api } from './client';

export const placeOrder = (sessionId, payload) => api.post(`/orders/${sessionId}`, payload);

export const quoteOrder = (sessionId, items, checkoutScope = 'single') =>
  api.post(`/orders/${sessionId}/quote`, { items, checkout_scope: checkoutScope });

export const fetchReceipt = (sessionId, txnId, language = 'en') =>
  api.get(`/orders/${sessionId}/receipt/${txnId}?language=${encodeURIComponent(language)}`);

export const choosePayment = (sessionId, txnId, paymentId, payload, language) =>
  api.post(`/orders/${sessionId}/${txnId}/shares/${paymentId}?language=${encodeURIComponent(language)}`, payload);
