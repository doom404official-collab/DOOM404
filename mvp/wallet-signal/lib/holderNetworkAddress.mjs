// Shared by frozen snapshots and server-side transfer decoding.
export const validNetworkAddress=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
