// The editor's "Connections": the smart home platforms House Control can link the plan's
// lamps and ACs to (Smart Life, Home Assistant, Philips Hue, Apple Home), the screens that
// connect each one, and the pickers that link a lamp or an AC to one of their devices.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { isNative, call } from '../bridge.js';
import { SERVICES, linkOf } from '../config.js';
import { compte, label, CAPABILITY_LABEL } from '../libelles.js';

const ORDER = ['smartlife', 'homeassistant', 'hue', 'homekit'];
const LOOK = {
  smartlife: { icon: 'plug', tint: '#ff7a3d', blurb: 'Tuya, Smart Life et les nombreuses marques basées dessus' },
  homeassistant: { icon: 'homeassistant', tint: '#18bcf2', blurb: 'Tout ce qu’il pilote : Zigbee, Matter, Nest, Xiaomi, Sonoff…' },
  hue: { icon: 'bulb', tint: '#c38bff', blurb: 'Un pont Hue sur ce réseau. Aucun compte nécessaire' },
  homekit: { icon: 'home', tint: '#ffb340', blurb: 'Accessoires HomeKit et Matter, via votre iPhone' },
};
const KIND_TITLES = { light: 'Lumières et prises', ac: 'Climatiseurs', sensor: 'Capteurs de température' };

export function createConnections({ rerender, toast, usedBy, onOpen }) {
  const boot = window.__HOUSE_BOOT__ || {};
  const state = {
    info: boot.services || {},
    devices: null,
    errors: {},
    loading: false,
    found: {},       // service -> discovered servers / bridges
    scanning: {},
    pairing: null,   // { host, until } while waiting for the Hue button
  };

  // The platforms this app offers: the native side lists them (the iPhone's App Store
  // edition has no Smart Life). A plain browser shows them all.
  const offered = () => (isNative && boot.services ? ORDER.filter((id) => id in state.info) : ORDER);
  const connected = (id) => Boolean(state.info[id]?.connected);
  const anyConnected = () => offered().some(connected);
  const devicesOf = (id) => (state.devices || []).filter((d) => d.service === id);

  async function refreshInfo() {
    if (!isNative) return;
    try { state.info = await call('services.info'); } catch { /* keep what we had */ }
  }

  async function load({ quiet = false } = {}) {
    if (!isNative || !anyConnected()) { state.devices = null; rerender(); return; }
    state.loading = true;
    if (!quiet) rerender();
    try {
      const r = await call('devices.all');
      state.devices = r.devices;
      state.errors = r.errors || {};
    } catch (e) {
      state.errors = { all: e.message };
    }
    state.loading = false;
    rerender();
  }

  // The Mac pushes this when the paired iPhone sent its Apple Home devices.
  window.house = window.house || {};
  window.house.servicesChanged = (info) => { state.info = info; load({ quiet: true }); };

  /* ---------- sidebar ---------- */

  function sidebarRow(active, select) {
    const n = offered().filter(connected).length;
    return h(`button.row.tuya-row${active ? '.active' : ''}`, { onclick: select },
      icon('link', 15), h('span.row-name', 'Connexions'),
      h(`span.pill${n ? '.on' : ''}`, n ? `${n} connecté${n > 1 ? 's' : ''}` : 'Mode démo'));
  }

  /* ---------- overview ---------- */

  function tile(id, size = 34) {
    return h('span.svc-tile', { vars: { '--tint': LOOK[id].tint, '--size': `${size}px` } }, icon(LOOK[id].icon, Math.round(size * 0.52), 2));
  }

  function statusText(id) {
    const info = state.info[id] || {};
    if (id === 'homekit' && info.remote) {
      return info.connected ? `${compte(info.count, 'appareil')} depuis ${info.from || 'votre iPhone'}` : 'À configurer sur votre iPhone';
    }
    if (!info.connected) return 'Non connecté';
    const count = devicesOf(id).length;
    const name = id === 'homeassistant' ? info.name : id === 'hue' ? info.name : id === 'smartlife' ? info.account : '';
    return [name, state.devices ? compte(count, 'appareil') : null].filter(Boolean).join(' · ') || 'Connecté';
  }

  function overview() {
    if (anyConnected() && !state.devices && !state.loading) setTimeout(() => load(), 0);
    return [
      h('div.svc-cards', offered().map((id) => h('button.svc-card', { onclick: () => onOpen(id) },
        tile(id),
        h('div.svc-text', h('b', SERVICES[id].name), h('span', LOOK[id].blurb)),
        h(`span.svc-status${connected(id) ? '.on' : ''}`, connected(id) ? icon('ok', 13, 2.4) : null, statusText(id)),
        icon('next', 16)))),
      h('p.note', 'Les lampes et les clims restent simulées tant que vous ne les reliez pas : choisissez-en une sur le plan, puis son appareil sous « Appareil réel ». Une même maison peut tout mélanger.'),
      isNative ? null : h('p.note.bad', 'La connexion fonctionne dans l’app House Control (ceci est l’aperçu dans le navigateur).'),
    ];
  }

  /* ---------- shared pieces ---------- */

  const section = (title, ...nodes) => h('section.block', h('h3', title), nodes);

  function deviceList(id) {
    if (state.loading) return h('p.note.busy', icon('spinner', 13), 'Récupération des appareils…');
    if (state.errors[id]) return h('p.note.bad', state.errors[id]);
    const list = devicesOf(id);
    if (!state.devices) return null;
    if (!list.length) return h('p.note', 'Connecté, mais aucune lampe, aucun climatiseur ni capteur de température n’a été trouvé.');
    const used = usedBy();
    const groups = ['light', 'ac', 'sensor'].map((kind) => [kind, list.filter((d) => d.kind === kind)]).filter(([, l]) => l.length);
    return h('div.devices-list', groups.map(([kind, items]) => [
      h('h3', `${KIND_TITLES[kind]} · ${items.length}`),
      items.map((d) => h('div.device',
        h(`span.dot${d.online ? '.on' : ''}`, { title: d.online ? 'En ligne' : 'Hors ligne' }),
        h('div', h('b', d.name), h('span', [d.room, d.detail].filter(Boolean).join(' · ') || d.id)),
        used.get(`${d.service}|${d.id}`) ? h('span.pill.on', used.get(`${d.service}|${d.id}`)) : null)),
    ]));
  }

  function connectedHeader(id, title, name, line) {
    return section(title,
      h('div.device', h('span.dot.on'), h('div', h('b', name), h('span', line))),
      h('div.fields',
        h('button.btn', { onclick: () => load() }, 'Actualiser les appareils'),
        h('button.btn', { onclick: () => disconnect(id) }, 'Déconnecter')));
  }

  async function disconnect(id) {
    try {
      state.info = await call('service.disconnect', { service: id });
      state.devices = state.devices?.filter((d) => d.service !== id) ?? null;
      toast(`${SERVICES[id].name} déconnecté`);
    } catch (e) { toast(e.message, true); }
    rerender();
  }

  async function scan(id) {
    if (!isNative || state.scanning[id]) return;
    state.scanning[id] = true;
    rerender();
    try {
      state.found[id] = (await call('services.discover', { service: id })).found;
    } catch { state.found[id] = []; }
    state.scanning[id] = false;
    rerender();
  }

  /* ---------- Home Assistant ---------- */

  const ha = { url: '', token: '', error: null, busy: false };

  function homeAssistant() {
    const info = state.info.homeassistant || {};
    if (info.connected) {
      if (!state.devices && !state.loading) setTimeout(() => load(), 0);
      return [connectedHeader('homeassistant', 'Serveur', info.name, [info.url, info.version && `version ${info.version}`].filter(Boolean).join(' · ')),
        deviceList('homeassistant')];
    }
    if (!state.found.homeassistant && !state.scanning.homeassistant) setTimeout(() => scan('homeassistant'), 0);
    const url = h('input', { type: 'url', spellcheck: 'false', placeholder: 'http://homeassistant.local:8123', value: ha.url });
    const token = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Jeton d’accès longue durée', value: ha.token });
    const ready = () => isNative && !ha.busy && ha.url.trim() && ha.token.trim();
    url.addEventListener('input', () => { ha.url = url.value; button.disabled = !ready(); });
    token.addEventListener('input', () => { ha.token = token.value; button.disabled = !ready(); });
    const connect = async () => {
      ha.busy = true; ha.error = null; rerender();
      try {
        state.info = await call('homeassistant.connect', { url: ha.url, token: ha.token });
        ha.token = '';
        toast(`Connecté à ${state.info.homeassistant?.name || 'Home Assistant'}`);
        await load();
      } catch (e) { ha.error = e.message; }
      ha.busy = false;
      rerender();
    };
    const button = h('button.btn.primary.wide', { onclick: connect, disabled: !ready() }, ha.busy ? 'Connexion…' : 'Se connecter');
    const found = state.found.homeassistant || [];
    return [
      section('Sur votre réseau',
        state.scanning.homeassistant ? h('p.note.busy', icon('spinner', 13), 'Recherche de Home Assistant…')
          : found.length ? found.map((s) => h('div.device',
            h('span.dot.on'), h('div', h('b', s.name), h('span', [s.url, s.version && `version ${s.version}`].filter(Boolean).join(' · '))),
            h('button.btn', { onclick: () => { ha.url = s.url; rerender(); } }, ha.url === s.url ? 'Sélectionné' : 'Utiliser')))
            : h('p.note', 'Aucun trouvé automatiquement. Saisissez son adresse ci-dessous.'),
        state.scanning.homeassistant ? null : h('button.btn.link', { onclick: () => scan('homeassistant') }, icon('radar', 13), 'Chercher à nouveau')),
      section('Connexion',
        h('label.field', h('span', 'Adresse'), url),
        h('label.field', h('span', 'Jeton d’accès'), token),
        h('ol.steps',
          h('li', 'Dans Home Assistant, ouvrez votre profil (votre nom en bas à gauche) → Sécurité.'),
          h('li', 'Sous « Jetons d’accès longue durée », appuyez sur Créer un jeton, nommez-le « House Control » et copiez-le ici.')),
        button,
        ha.error ? h('p.note.bad', ha.error) : null,
        h('p.note', 'Le jeton reste sur ce Mac (et part vers les iPhone jumelés, par leur lien chiffré). Les lumières, interrupteurs, climatiseurs et capteurs de température apparaissent ici.')),
    ];
  }

  /* ---------- Philips Hue ---------- */

  let pairTimer = 0;
  function stopPairing() { clearInterval(pairTimer); pairTimer = 0; state.pairing = null; }

  function pairHue(bridge) {
    stopPairing();
    state.pairing = { ...bridge, until: Date.now() + 60_000, error: null };
    const attempt = async () => {
      if (!state.pairing) return;
      if (Date.now() > state.pairing.until) {
        state.pairing.error = 'Personne n’a appuyé sur le bouton à temps. Réessayez.';
        clearInterval(pairTimer);
        rerender();
        return;
      }
      try {
        const r = await call('hue.pair', { host: bridge.host, bridgeId: bridge.bridgeId, name: bridge.name });
        if (r.waiting) { rerender(); return; }
        stopPairing();
        state.info = r;
        toast(`Jumelé avec ${state.info.hue?.name || 'le pont Hue'}`);
        await load();
      } catch (e) {
        if (state.pairing) state.pairing.error = e.message;
        clearInterval(pairTimer);
      }
      rerender();
    };
    attempt();
    pairTimer = setInterval(attempt, 2000);
    rerender();
  }

  const hueManual = { host: '' };

  function hue() {
    const info = state.info.hue || {};
    if (info.connected) {
      if (!state.devices && !state.loading) setTimeout(() => load(), 0);
      return [connectedHeader('hue', 'Pont', info.name, [info.host, info.bridgeId].filter(Boolean).join(' · ')),
        deviceList('hue')];
    }
    if (state.pairing) {
      const left = Math.max(0, Math.ceil((state.pairing.until - Date.now()) / 1000));
      return [section('Jumelage',
        h('div.press',
          h('div.press-button', h('span')),
          h('div', h('b', 'Appuyez sur le bouton rond du pont'), h('span', state.pairing.error || `${state.pairing.name || state.pairing.host} · attente ${left} s`))),
        h('div.fields',
          state.pairing.error ? h('button.btn', { onclick: () => pairHue(state.pairing) }, 'Réessayer') : null,
          h('button.btn', { onclick: () => { stopPairing(); rerender(); } }, 'Annuler')),
        h('p.note', 'Le gros bouton sur le dessus du pont Hue laisse entrer une app pendant 30 secondes. House Control garde la clé obtenue, sur ce Mac.'))];
    }
    if (!state.found.hue && !state.scanning.hue) setTimeout(() => scan('hue'), 0);
    const found = state.found.hue || [];
    const host = h('input', { type: 'text', spellcheck: 'false', placeholder: 'ex. 192.168.1.20', value: hueManual.host });
    const pairButton = h('button.btn.wide', { onclick: () => pairHue({ host: hueManual.host.trim(), name: 'Pont Hue' }), disabled: !isNative || !hueManual.host.trim() }, 'Jumeler');
    host.addEventListener('input', () => { hueManual.host = host.value; pairButton.disabled = !isNative || !host.value.trim(); });
    return [
      section('Sur votre réseau',
        state.scanning.hue ? h('p.note.busy', icon('spinner', 13), 'Recherche de ponts Hue…')
          : found.length ? found.map((b) => h('div.device',
            h('span.dot.on'), h('div', h('b', b.name), h('span', [b.host, b.bridgeId].filter(Boolean).join(' · '))),
            h('button.btn.primary', { onclick: () => pairHue(b), disabled: !isNative }, 'Jumeler')))
            : h('p.note', 'Aucun pont trouvé automatiquement. Saisissez son adresse ci-dessous (l’app Hue l’affiche dans Réglages → Mon système Hue).'),
        state.scanning.hue ? null : h('button.btn.link', { onclick: () => scan('hue') }, icon('radar', 13), 'Chercher à nouveau')),
      section('Ou par adresse',
        h('label.field', h('span', 'Adresse du pont'), host),
        pairButton),
    ];
  }

  /* ---------- Apple Home ---------- */

  function homeKit() {
    const info = state.info.homekit || {};
    const nodes = [];
    if (info.connected) {
      if (!state.devices && !state.loading) setTimeout(() => load(), 0);
      const when = info.updated ? new Date(info.updated * 1000).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
      nodes.push(section('Depuis votre iPhone',
        h('div.device', h('span.dot.on'), h('div', h('b', info.from || 'iPhone'), h('span', `${compte(info.count, 'appareil')} · envoyés le ${when}`))),
        h('div.fields', h('button.btn', { onclick: () => disconnect('homekit') }, 'Oublier cette liste'))),
      deviceList('homekit'));
    }
    nodes.push(section(info.connected ? 'Fonctionnement' : 'À configurer sur votre iPhone',
      h('ol.steps',
        h('li', 'Jumelez votre iPhone avec ce Mac : clic droit sur l’icône de la barre des menus → Jumeler un téléphone…'),
        h('li', 'Sur l’iPhone : House Control → Réglages → Apple Home → Connecter, puis autorisez l’accès à vos données Maison.'),
        h('li', 'Ses lampes, climatiseurs et thermomètres apparaissent ici. Reliez-les comme n’importe quel autre appareil.')),
      h('p.note', 'Apple réserve HomeKit aux apps iPhone, iPad et App Store : c’est donc l’app iPhone qui pilote ces appareils. Sur le Mac, ils affichent ce que vous réglez mais restent simulés.')));
    return nodes;
  }

  /* ---------- detail screen ---------- */

  function detail(id, smartLifePanel) {
    if (id === 'smartlife') return smartLifePanel();
    if (id === 'homeassistant') return homeAssistant();
    if (id === 'hue') return hue();
    return homeKit();
  }

  /* ---------- linking a lamp or an AC ---------- */

  function optionLabel(d) {
    return `${d.name}${d.room ? ` — ${d.room}` : ''}${d.online ? '' : ' (hors ligne)'}`;
  }

  function picker(kind, current, include = () => true) {
    const select = h('select');
    select.append(h('option', { value: '' }, kind === 'sensor' ? 'Aucun — estimée' : 'Non relié — simulé'));
    let found = false;
    for (const id of offered()) {
      const list = devicesOf(id).filter((d) => d.kind === kind && include(d));
      if (!list.length) continue;
      select.append(h('optgroup', { label: SERVICES[id].name }, list.map((d) => {
        const value = `${d.service}|${d.id}`;
        if (value === current) found = true;
        return h('option', { value }, optionLabel(d));
      })));
    }
    if (current && !found) {
      const [service, id] = current.split('|');
      select.append(h('option', { value: current }, `${SERVICES[service]?.short || service} : ${id} (introuvable pour l’instant)`));
    }
    select.value = current;
    return select;
  }

  const find = (value) => (state.devices || []).find((d) => `${d.service}|${d.id}` === value);

  /** The "Real device" section of a lamp or an AC. `onLinked(device)` adapts the item. */
  function deviceSection(item, kind, { snapshot, changed }) {
    const link = linkOf(item);
    const current = link ? `${link.service}|${link.id}` : '';
    if (!anyConnected()) {
      return section('Appareil réel',
        h('p.note', 'Simulé. Connectez Smart Life, Home Assistant, Philips Hue ou Apple Home pour piloter le vrai.'),
        h('button.btn.wide', { onclick: () => onOpen(null) }, icon('link', 14), 'Ouvrir les connexions'));
    }
    if (!state.devices && !state.loading) setTimeout(() => load({ quiet: true }), 0);
    const select = picker(kind, current);
    select.addEventListener('change', () => {
      snapshot();
      const value = select.value;
      delete item.link;
      if (item.tuya) { delete item.tuya.deviceId; if (!Object.keys(item.tuya).length) delete item.tuya; }
      const device = find(value);
      if (value) {
        const [service, id] = value.split('|');
        if (service === 'smartlife') item.tuya = { ...(item.tuya || {}), deviceId: id };
        else item.link = { service, id };
        // Smart Life sensors only work beside a Smart Life AC.
        if (service !== 'smartlife' && item.tuya) delete item.tuya;
      }
      let note = null;
      if (device && kind === 'light' && device.capabilities) {
        item.capabilities = [...device.capabilities];
        note = device.capabilities.length ? `Fonctions reprises : ${device.capabilities.map((c) => label(CAPABILITY_LABEL, c)).join(', ')}` : 'Repris : un simple interrupteur marche/arrêt';
      }
      if (device && kind === 'ac' && device.min != null) { item.min = Math.round(device.min); item.max = Math.round(device.max); }
      changed(note);
    });
    const device = find(current);
    const info = device ? [SERVICES[device.service].name, device.detail, device.room].filter(Boolean).join(' · ')
      : current && state.devices ? 'Cet appareil est introuvable sur sa plateforme pour le moment.'
        : state.loading ? 'Chargement de vos appareils…' : '';
    const offline = device && !device.online;
    return section('Appareil réel',
      h('label.field', h('span', 'Appareil'), select),
      info ? h(`p.note${offline ? '.bad' : ''}`, offline ? `${info} · hors ligne` : info) : null,
      device?.service === 'homekit' && state.info.homekit?.remote ? h('p.note', 'Piloté depuis votre iPhone ; simulé sur ce Mac.') : null,
      Object.keys(state.errors).length ? h('p.note.bad', Object.entries(state.errors).map(([s, e]) => `${SERVICES[s]?.name || s}: ${e}`).join(' · ')) : null);
  }

  /** An AC's thermometer: any platform's sensor (a Smart Life one only beside a Smart Life AC). */
  function sensorSection(item, { snapshot, changed }) {
    const link = linkOf(item);
    const current = item.sensor?.id ? `${item.sensor.service}|${item.sensor.id}`
      : item.tuya?.sensorId ? `smartlife|${item.tuya.sensorId}` : '';
    const select = picker('sensor', current, (d) => d.service !== 'smartlife' || link?.service === 'smartlife');
    select.addEventListener('change', () => {
      snapshot();
      delete item.sensor;
      if (item.tuya) delete item.tuya.sensorId;
      const [service, id] = select.value ? select.value.split('|') : [];
      if (service === 'smartlife') item.tuya = { ...(item.tuya || {}), sensorId: id };
      else if (service) item.sensor = { service, id };
      changed();
    });
    return section('Température de la pièce',
      h('label.field', h('span', 'Thermomètre'), select),
      h('p.note', 'Un capteur de température dans la même pièce. Sans capteur, la mesure de la clim est utilisée, ou la température est estimée.'));
  }

  /** "id → plan item name" for every device the plan links, to mark them in the lists. */
  function usedMap(doc) {
    const out = new Map();
    for (const d of [...doc.lights, ...doc.acs]) {
      const l = linkOf(d);
      if (l) out.set(`${l.service}|${l.id}`, d.name || d.id);
      if (d.sensor?.id) out.set(`${d.sensor.service}|${d.sensor.id}`, `${d.name || d.id} · pièce`);
      if (d.tuya?.sensorId) out.set(`smartlife|${d.tuya.sensorId}`, `${d.name || d.id} · pièce`);
    }
    return out;
  }

  return {
    state, load, refreshInfo, sidebarRow, overview, detail, tile, deviceSection, sensorSection, usedMap,
    connected, stopPairing,
    title: (id) => SERVICES[id]?.name,
    blurb: (id) => LOOK[id]?.blurb,
  };
}
