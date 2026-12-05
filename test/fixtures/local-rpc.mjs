// Test scripts may send transactions only to an explicit local HTTP endpoint.
export function localRpc(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || url.username || url.password) {
    throw Error('Contract tests require a loopback HTTP RPC without credentials');
  }
  return url.href;
}
