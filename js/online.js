/* İsimle eşleşen 1v1 bağlantısı (PeerJS / WebRTC): oyun verisi iki cihaz arasında doğrudan akar */
const PREFIX = 'kartal1v1-';
export const slug = name => String(name).toLocaleLowerCase('tr').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[^a-z0-9]/g, '').slice(0, 16);

let peer = null, conn = null, beat = 0, watch = 0;
function options() {
  // yalnız yerel testte kendi sunucumuz kullanılabilir
  const port = /^(localhost|127\.)/.test(location.hostname) && new URLSearchParams(location.search).get('ps');
  return port ? { host: location.hostname, port: +port, path: '/', secure: false } : {};
}
export function close() {
  clearInterval(beat); clearInterval(watch);
  try { conn?.close(); peer?.destroy(); } catch {}
  conn = peer = null;
}
export const send = msg => { if (conn?.open) conn.send(msg); };

function wire(c, on) {
  conn = c; let last = Date.now(), lost = false;
  const drop = () => { if (lost || conn !== c) return; lost = true; close(); on.closed(); };
  c.on('open', () => {
    last = Date.now(); on.open();
    beat = setInterval(() => send({ t: 'ping' }), 2000);
    watch = setInterval(() => { if (Date.now() - last > 20000) drop(); }, 3000);
  });
  c.on('data', d => { last = Date.now(); if (d && typeof d === 'object' && d.t !== 'ping') on.data(d); });
  c.on('close', drop); c.on('error', drop);
}
const ERRORS = {
  'unavailable-id': 'Bu isim şu an kullanılıyor. Başka bir isim yaz.',
  'peer-unavailable': 'Bu isimde açık bir oda yok. Arkadaşın önce ODA KUR demeli.',
  network: 'Eşleşme sunucusuna ulaşılamadı. İnternetini kontrol et.', 'server-error': 'Eşleşme sunucusu cevap vermiyor.',
  'browser-incompatible': 'Bu tarayıcı online oyunu desteklemiyor.',
};
function makePeer(id, on) {
  close();
  if (!window.Peer) { on.error('Online kütüphanesi yüklenemedi.'); return null; }
  peer = id ? new window.Peer(id, options()) : new window.Peer(options());
  peer.on('error', e => { if (conn?.open) return; close(); on.error(ERRORS[e.type] || 'Bağlantı kurulamadı (' + e.type + ').'); });
  return peer;
}
export function host(name, on) {
  const p = makePeer(PREFIX + slug(name), on); if (!p) return;
  p.on('open', () => on.waiting());
  p.on('connection', c => { if (conn) { c.on('open', () => c.close()); return; } wire(c, on); });
}
export function join(friend, on) {
  const p = makePeer(null, on); if (!p) return;
  p.on('open', () => {
    wire(p.connect(PREFIX + slug(friend), { reliable: true }), on);
    setTimeout(() => { if (peer === p && !conn?.open) { close(); on.error('Bağlanılamadı. İkiniz de farklı bir internetten (Wi-Fi) deneyin.'); } }, 20000);
  });
}
