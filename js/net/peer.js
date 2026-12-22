// Room codes over PeerJS signalling. After the handshake the game traffic is peer-to-peer.
import { linkFromPeer } from './link.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PREFIX = 'purrfectparlor-v2-';
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export function randomCode() {
  let c = '';
  for (let i = 0; i < 4; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return c;
}

export function normalizeCode(c) {
  return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

function peerOptions() {
  const o = { config: { iceServers: ICE }, debug: 0 };
  const q = new URLSearchParams(location.search).get('peer');
  if (q) {
    const [host, port] = q.split(':');
    Object.assign(o, { host, port: Number(port) || 9000, path: '/', secure: location.protocol === 'https:' && host !== 'localhost' });
  }
  return o;
}

function friendly(err) {
  const t = err && err.type;
  if (t === 'peer-unavailable') return 'Room not found. Check the code.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Can\u2019t reach the matchmaking server. Check your internet and try again.';
  if (t === 'browser-incompatible') return 'This browser can\u2019t do live connections.';
  return 'Connection problem' + (t ? ' (' + t + ')' : '') + '.';
}

/** Host a room. Calls onCode(code) when ready and onLink(link) for each guest, up to maxGuests. */
export function hostRoom({ onCode, onLink, onError, maxGuests = 3 }) {
  if (typeof Peer === 'undefined') { onError && onError('Matchmaking library missing.'); return { destroy() {} }; }
  let peer = null, dead = false, tries = 0, count = 0, open = true;
  function attempt() {
    if (dead) return;
    const code = randomCode();
    peer = new Peer(PREFIX + code, peerOptions());
    peer.on('open', () => onCode && onCode(code));
    peer.on('connection', conn => {
      let opened = false;
      conn.on('open', () => {
        // PeerJS sometimes reports 'open' twice; a second link would seat the same guest twice.
        if (opened) return;
        opened = true;
        if (!open || count >= maxGuests) { conn.send({ t: 'busy' }); setTimeout(() => conn.close(), 200); return; }
        count++;
        const L = linkFromPeer(conn, null);
        onLink(L);
        conn.on('close', () => { count = Math.max(0, count - 1); });
      });
    });
    peer.on('error', err => {
      if (dead) return;
      if (err.type === 'unavailable-id' && tries++ < 5) { try { peer.destroy(); } catch (_) {} attempt(); return; }
      if (!count) onError && onError(friendly(err));
    });
    peer.on('disconnected', () => { if (!dead && open) { try { peer.reconnect(); } catch (_) {} } });
  }
  attempt();
  return {
    destroy() { dead = true; if (peer) { try { peer.destroy(); } catch (_) {} } },
    /** Stop accepting new guests (keeps existing connections). */
    stopListening() { open = false; if (peer) { try { peer.disconnect(); } catch (_) {} } },
  };
}

/** Join a room by code. */
export function joinRoom(code, { onLink, onError }) {
  if (typeof Peer === 'undefined') { onError && onError('Matchmaking library missing.'); return { destroy() {} }; }
  let dead = false, done = false;
  const peer = new Peer(peerOptions());
  const timer = setTimeout(() => { if (!done && !dead) { onError && onError('No answer from that room. Are both phones online?'); cleanup(); } }, 20000);
  function cleanup() { dead = true; clearTimeout(timer); try { peer.destroy(); } catch (_) {} }
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + normalizeCode(code), { serialization: 'json', reliable: true });
    conn.on('open', () => {
      if (dead || done) return;
      done = true; clearTimeout(timer);
      onLink(linkFromPeer(conn, peer));
      try { peer.disconnect(); } catch (_) {} // signalling no longer needed
    });
  });
  peer.on('error', err => { if (!done && !dead) { onError && onError(friendly(err)); cleanup(); } });
  return { destroy() { if (!done) cleanup(); } };
}
