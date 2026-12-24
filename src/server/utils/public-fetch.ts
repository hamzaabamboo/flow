import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { badRequest } from './errors';

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 15_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const nonPublic = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3]
] as const) {
  nonPublic.addSubnet(network, prefix, 'ipv4');
}
// Tunnels that carry an IPv4 address inside the public IPv6 range, and documentation addresses
nonPublic.addSubnet('2001::', 32, 'ipv6');
nonPublic.addSubnet('2001:db8::', 32, 'ipv6');
nonPublic.addSubnet('2002::', 16, 'ipv6');

const publicIpv6 = new BlockList();
publicIpv6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !nonPublic.check(address, 'ipv4');
  if (isIP(address) !== 6) return false;
  return publicIpv6.check(address, 'ipv6') && !nonPublic.check(address, 'ipv6');
}

const allowedHosts = () =>
  (process.env.OUTBOUND_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

// One message for private and unknown names, so nobody can use it to list internal hosts
const refused = () => badRequest('This address is not reachable from the public internet');

async function resolveAddress({ hostname }: URL): Promise<string> {
  const host = hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host)
    ? [host]
    : await lookup(host, { all: true }).then(
        (found) => found.map(({ address }) => address),
        () => []
      );

  const allowed = allowedHosts().includes(host);
  if (addresses.length === 0 || !(allowed || addresses.every(isPublicAddress))) throw refused();

  return addresses.find((address) => isIP(address) === 4) ?? addresses[0];
}

/**
 * Fetch an address that a user entered. Private networks are refused, also after a redirect.
 * The connection goes to the checked address, so the name cannot change between check and use.
 */
export async function fetchPublic(url: string, init: RequestInit = {}): Promise<Response> {
  const signal = init.signal ?? AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
  const headers = new Headers(init.headers);
  let { method = 'GET', body } = init;
  let target = new URL(url);

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    if (!['http:', 'https:'].includes(target.protocol)) throw refused();

    // Each redirect depends on the answer before it
    // oxlint-disable-next-line no-await-in-loop
    const address = await resolveAddress(target);
    const connection = new URL(target);
    connection.hostname = isIP(address) === 6 ? `[${address}]` : address;
    connection.username = '';
    connection.password = '';
    headers.set('Host', target.host);

    // Bun shares open connections per address, whichever name their certificate was checked for
    const keepalive = false;
    // oxlint-disable-next-line no-await-in-loop
    const response = await fetch(connection.href, {
      method,
      body,
      headers,
      signal,
      keepalive,
      redirect: 'manual'
    });

    const location = response.headers.get('location');
    if (!REDIRECT_STATUSES.has(response.status) || !location) return response;

    const next = new URL(location, target);
    if (next.origin !== target.origin) headers.delete('Authorization');
    if (response.status === 303 || (response.status < 303 && method === 'POST')) {
      method = 'GET';
      body = undefined;
      headers.delete('Content-Type');
    }
    target = next;
  }

  throw badRequest('This address redirects too often');
}
