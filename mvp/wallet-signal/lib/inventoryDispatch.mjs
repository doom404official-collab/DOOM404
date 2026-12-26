import {AsyncLocalStorage} from 'node:async_hooks';
// Notification only. No authority, credentials or shared request metadata.
export const inventoryDispatch=new AsyncLocalStorage();

// A one-shot start signal scoped to the fresh foreground mint page only.
export const originDispatch=new AsyncLocalStorage();
