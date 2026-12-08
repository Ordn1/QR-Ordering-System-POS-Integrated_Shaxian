import { api } from './client';

export const quotePos = (payload) => api.post('/pos/quote', payload);
export const createPosOrder = (payload) => api.post('/pos/orders', payload);
