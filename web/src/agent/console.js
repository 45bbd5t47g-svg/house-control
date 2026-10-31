// The AI Access window: start and stop the private link, hand it to an assistant, choose
// what the assistant may do, and watch what it does. The native shell owns the link
// (AgentController.swift) and sends its status here; in a plain browser a stand-in
// plays the same states so the page can be worked on with `vite dev`.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { isNative, post, incoming } from '../bridge.js';
import './console.css';

const CLIENT_COLORS = {
  ChatGPT: '#19c37d', Claude: '#e08a5f', 'Claude Code': '#e08a5f', Cursor: '#e6e9f2', Gemini: '#6ea8ff',
  Perplexity: '#3fc1c9', Copilot: '#8ab4ff', 'House Control': '#8a94ab',
};
const clientColor = (name) => CLIENT_COLORS[name] || '#b9a6ff';

const TABS = [
  { id: 'chat', label: 'Tout chat' },
  { id: 'claude', label: 'Claude' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'code', label: 'Code et agents' },
];

export function bootConsole(root) {
  document.documentElement.classList.add('mode-agent');
  let status = window.__HOUSE_BOOT__?.agent || { state: 'off', reach: 'internet', autoStop: '8h', control: true, edit: true, activity: [], tunnel: { installed: true } };
  let tab = 'chat';
  const send = isNative ? post : fakeNative((s) => { status = s; render(); });

  /* ---------- skeleton ---------- */

  // The ring is four still gradients stacked under the core; their opacities drift, so the colours
  // seem to flow around it. Only opacity animates: WebKit composites it without repainting.
  const orb = h('div.orb', h('div.orb-glow'),
    h('div.orb-ring', h('i.c1'), h('i.c2'), h('i.c3'), h('i.dim')),
    h('div.orb-core', icon('sparkles', 30, 1.8)));
  const pill = h('div.pill');
  const primary = h('button.primary', { onclick: () => send(status.state === 'live' || status.state === 'starting' ? 'agent.stop' : 'agent.start', { reach: status.reach }) });
  const reachSeg = segmented([['internet', 'globe', 'Par Internet'], ['local', 'laptop', 'Ce Mac uniquement']],
    (v) => send('agent.settings', { reach: v }));
  const callout = h('div.callout');
  const hero = h('header.hero', orb,
    h('h1', 'Accès IA'),
    h('p.lede', 'Laissez ChatGPT, Claude ou tout autre assistant IA voir et piloter votre maison — par un lien privé qui ne vit que le temps que vous voulez.'),
    pill, primary, reachSeg.el, callout);

  const urlText = h('span.url-text');
  const linkHint = h('p.hint');
  const chatActions = h('div.actions',
    h('button.action', { onclick: (ev) => { copy(chatPrompt()); flash(ev.currentTarget, 'Copié'); } }, icon('chat', 16), h('span', 'Copier pour un chat')),
    h('button.action', { onclick: () => send('agent.open', { url: status.link }) }, icon('book', 16), h('span', 'Ouvrir le guide')));
  const linkCard = h('section.card.link-card',
    h('div.card-head', h('span.card-title', icon('key', 15), 'Votre lien privé'),
      h('button.ghost', { title: 'Créer un nouveau lien ; l’actuel cessera de fonctionner', onclick: () => { send('agent.stop'); setTimeout(() => send('agent.start', { reach: status.reach }), 250); } }, icon('rotate', 13), 'Nouveau lien')),
    h('div.url', urlText, copyButton(() => status.link)),
    chatActions, linkHint);

  const tabBar = h('div.tabs');
  const tabBody = h('div.tab-body');
  const connectCard = h('section.card', h('div.card-head', h('span.card-title', icon('link', 15), 'Connecter un assistant')), tabBar, tabBody);

  const controlToggle = toggle((v) => send('agent.settings', { control: v }));
  const editToggle = toggle((v) => send('agent.settings', { edit: v }));
  const stopSeg = segmented([['1h', null, '1 heure'], ['8h', null, '8 heures'], ['never', null, 'Jamais']], (v) => send('agent.settings', { autoStop: v }));
  const permsCard = h('section.card',
    h('div.card-head', h('span.card-title', icon('shield', 15), 'Ce qu’il peut faire')),
    row('sun', 'Lumières, climatisation et scènes', 'Allumer et faire varier les lumières, régler les climatiseurs, lancer des scènes', controlToggle.el),
    row('box', 'Votre maison en 3D', 'Recréer des pièces d’après photos, déplacer des meubles, ajouter des appareils — toujours annulable', editToggle.el),
    h('div.row.column', h('div.row-text', h('div.row-title', icon('clock', 15), 'Arrêter le lien automatiquement')), stopSeg.el));

  const feed = h('ul.feed');
  const undo = h('button.ghost', { onclick: () => send('agent.undo') }, icon('undo', 13), 'Annuler la modification');
  const activityCard = h('section.card', h('div.card-head', h('span.card-title', icon('activity', 15), 'Activité'), undo), feed);

  const footer = h('footer.privacy',
    h('div.privacy-title', icon('shield', 15), 'Privé par conception'),
    h('ul',
      h('li', 'Tout tourne sur ce Mac. Aucun serveur House Control, aucun compte, rien n’est stocké ailleurs.'),
      h('li', 'Le lien contient un secret de 128 bits. Sans lui, chaque adresse répond « introuvable ».'),
      h('li', 'Arrêter y met fin aussitôt — l’adresse elle-même cesse d’exister. Chaque démarrage en crée une nouvelle.'),
      h('li', 'Les identifiants des appareils et les connexions ne quittent jamais le Mac. Cloudflare ne fait que relayer la connexion chiffrée.')));

  const page = h('div.agent', hero, linkCard, connectCard, permsCard, activityCard, footer);
  root.replaceChildren(page);

  /* ---------- pieces ---------- */

  function row(iconName, title, text, control) {
    return h('div.row', h('div.row-icon', icon(iconName, 16)), h('div.row-text', h('div.row-title', title), h('div.row-sub', text)), control);
  }

  function toggle(onChange) {
    const el = h('button.ai-switch', { role: 'switch', onclick: () => { const v = el.getAttribute('aria-checked') !== 'true'; set(v); onChange(v); } }, h('i'));
    const set = (v) => el.setAttribute('aria-checked', String(v));
    return { el, set };
  }

  function segmented(options, onChange) {
    const buttons = new Map();
    const el = h('div.seg', options.map(([value, iconName, label]) => {
      const b = h('button', { onclick: () => { if (!el.classList.contains('locked')) { set(value); onChange(value); } } }, iconName ? icon(iconName, 13) : null, label);
      buttons.set(value, b);
      return b;
    }));
    const set = (value) => { for (const [v, b] of buttons) b.classList.toggle('on', v === value); };
    return { el, set };
  }

  function copyButton(text) {
    const b = h('button.copy', { title: 'Copier', onclick: () => { copy(text()); flash(b, 'Copié'); } }, icon('copy', 14), h('span', 'Copier'));
    return b;
  }

  function flash(button, label) {
    const span = button.querySelector('span');
    if (!span) return;
    const before = span.textContent;
    span.textContent = label;
    button.classList.add('done');
    setTimeout(() => { span.textContent = before; button.classList.remove('done'); }, 1400);
  }

  function copy(text) {
    if (!text) return;
    if (isNative) post('agent.copy', { text });
    else navigator.clipboard?.writeText(text).catch(() => {});
  }

  function chatPrompt() {
    return `Tu peux piloter ma maison avec House Control. Ouvre ce lien privé et suis ses instructions : ${status.link}\n\n`;
  }

  function codeBlock(text, label = 'Copier') {
    const b = h('button.copy.small', { onclick: () => { copy(text); flash(b, 'Copié'); } }, icon('copy', 13), h('span', label));
    return h('div.code', h('code', text), b);
  }

  function steps(...items) {
    const start = typeof items[0] === 'number' ? items.shift() : 1;
    return h('ol.steps', { vars: { '--start': start - 1 } }, items.map((i) => h('li', i)));
  }

  function renderTab() {
    for (const b of tabBar.children) b.classList.toggle('on', b.dataset.id === tab);
    const live = status.state === 'live';
    const mcp = live ? status.mcp : 'Démarrez l’accès IA pour obtenir l’adresse';
    const link = live ? status.link : 'Démarrez l’accès IA pour obtenir le lien';
    let body;
    if (tab === 'chat') {
      body = [
        h('p', 'Fonctionne avec les assistants capables d’ouvrir des pages web : ChatGPT, Claude, Gemini, Perplexity, Grok.'),
        steps(h('span', h('b', 'Copier pour un chat'), ' ci-dessus, puis collez-le dans une nouvelle conversation.'),
          h('span', 'Ajoutez ce que vous voulez : ', h('em', '« baisse le salon à 30 % et rafraîchis la chambre à 22° »'), '.'),
          h('span', 'L’assistant lit le guide derrière le lien et ouvre les liens d’action correspondants. Suivez leur arrivée ci-dessous.')),
        h('p.muted', 'Pour envoyer des photos de vos pièces et modifier le modèle 3D, ajoutez-le plutôt comme connecteur (Claude, ChatGPT) — cela demande plus que d’ouvrir des liens.'),
      ];
    } else if (tab === 'claude') {
      body = [
        steps(h('span', 'Dans Claude, ouvrez ', h('b', 'Paramètres → Connecteurs → Ajouter un connecteur personnalisé'), '.'),
          h('span', 'Nommez-le ', h('b', 'House Control'), ' et collez cette adresse :')),
        codeBlock(mcp),
        steps(3, h('span', 'Dans une conversation, activez-le depuis le menu des outils et demandez ce que vous voulez — ou joignez des photos : ', h('em', '« voici mon salon, recrée-le en 3D »'), '.')),
      ];
    } else if (tab === 'chatgpt') {
      body = [
        steps(h('span', 'Dans ChatGPT, ouvrez ', h('b', 'Paramètres → Applications et connecteurs → Avancé'), ' et activez le ', h('b', 'mode développeur'), '.'),
          h('span', h('b', 'Créez'), ' un connecteur nommé ', h('b', 'House Control'), ' avec cette adresse MCP, sans authentification :')),
        codeBlock(mcp),
        steps(3, h('span', 'Dans une conversation, choisissez le mode développeur, ajoutez House Control et parlez à votre maison.')),
        h('p.muted', 'Pas de mode développeur ? « Copier pour un chat » fonctionne dans toute conversation ChatGPT qui peut naviguer sur le web.'),
      ];
    } else {
      body = [
        h('p', h('b', 'Claude Code')),
        codeBlock(live ? `claude mcp add --transport http house-control ${status.mcp}` : mcp),
        h('p', h('b', 'Cursor, Windsurf, VS Code et autres clients MCP')),
        codeBlock(live ? JSON.stringify({ mcpServers: { 'house-control': { url: status.mcp } } }) : mcp),
        h('p', h('b', 'Tout agent ou script'), ' — du HTTP simple en JSON. Outils : ', h('code.inline', 'GET …/api/tools'), ', en lancer un : ', h('code.inline', 'POST …/api/<tool>'), ', OpenAPI : ', h('code.inline', '…/openapi.json'), '.'),
        codeBlock(link),
      ];
    }
    tabBody.replaceChildren(...body);
  }

  for (const t of TABS) tabBar.append(h('button', { 'data-id': t.id, onclick: () => { tab = t.id; renderTab(); } }, t.label));

  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 45) return 'à l’instant';
    if (s < 3600) return `${Math.round(s / 60)} min`;
    return new Date(ms).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' });
  }

  function left(ms) {
    const m = Math.max(0, Math.round((ms - Date.now()) / 60000));
    return m >= 60 ? `encore ${Math.floor(m / 60)} h ${m % 60} min` : `encore ${m} min`;
  }

  let shown = new Set();
  let shownLocal = null;
  function renderFeed() {
    const entries = (status.activity || []).slice().reverse();
    // Reads ("Looked at the home") are folded into the action that follows them.
    const visible = entries.filter((e, i) => !e.quiet || i === 0 || !entries[i - 1] || entries[i - 1].client !== e.client).slice(0, 40);
    if (!visible.length) {
      feed.replaceChildren(h('li.empty', icon('sparkles', 16), h('span', status.state === 'live'
        ? 'En attente de votre assistant. Ce qu’il lit et fait s’affiche ici, en direct.'
        : 'Rien pour l’instant. Démarrez l’accès IA, donnez le lien à un assistant et regardez-le travailler ici.')));
      return;
    }
    feed.replaceChildren(...visible.map((e) => {
      const key = `${e.time}|${e.title}`;
      const item = h(`li${e.ok ? '' : '.bad'}${e.quiet ? '.quiet' : ''}${shown.has(key) ? '' : '.fresh'}`,
        h('span.who', { vars: { '--c': clientColor(e.client) } }, e.client === 'House Control' ? icon('home', 11, 2.2) : icon('sparkles', 11, 2.2), e.client),
        h('span.what', e.title),
        h('time', ago(e.time)));
      shown.add(key);
      return item;
    }));
  }

  /* ---------- state ---------- */

  function render() {
    const s = status.state;
    page.dataset.state = s;
    const label = {
      off: 'Arrêté', starting: status.reach === 'local' ? 'Démarrage…' : 'Ouverture d’un tunnel privé…',
      live: status.stopsAt ? `En ligne · ${left(status.stopsAt)}` : 'En ligne',
      error: 'Arrêté', setup: 'Configuration initiale',
    }[s] || s;
    pill.replaceChildren(h('i.dot'), h('span', label), ...(s === 'live' ? [h('span.pill-reach', status.reach === 'local' ? 'Ce Mac' : 'Internet')] : []));
    primary.replaceChildren(...(s === 'live' ? [icon('stop', 15, 2.4), 'Arrêter l’accès IA'] : s === 'starting' ? [h('i.spinner'), 'Annuler'] : [icon('sparkles', 17, 2), 'Démarrer l’accès IA']));
    primary.classList.toggle('stop', s === 'live' || s === 'starting');
    reachSeg.set(status.reach);
    reachSeg.el.classList.toggle('locked', s === 'live' || s === 'starting');

    if (s === 'setup') {
      const t = status.tunnel || {};
      callout.className = 'callout info';
      callout.replaceChildren(...[
        h('div.callout-title', icon('download', 15), 'Installer une fois le tunnel de Cloudflare'),
        h('p', 'Par Internet, votre Mac est joint via le tunnel rapide gratuit de Cloudflare (', h('code.inline', 'cloudflared'), ', environ 20 Mo, depuis le GitHub de Cloudflare). Aucun compte Cloudflare n’est nécessaire.'),
        t.error ? h('p.err', t.error) : null,
        h('div.callout-actions',
          h('button.primary.small', { disabled: t.downloading || null, onclick: () => send('agent.install') }, t.downloading ? [h('i.spinner'), 'Téléchargement…'] : [icon('download', 14), 'Télécharger']),
          h('button.ghost', { onclick: () => send('agent.start', { reach: 'local' }) }, 'Utiliser ce Mac uniquement')),
        h('p.muted', 'Ou dans le Terminal : ', h('code.inline', 'brew install cloudflared'))].filter(Boolean));
    } else if (s === 'error') {
      callout.className = 'callout bad';
      callout.replaceChildren(h('div.callout-title', icon('close', 15), 'Accès IA arrêté'), h('p', status.error || 'Un problème est survenu.'));
    } else {
      callout.className = 'callout hidden';
      callout.replaceChildren();
    }

    linkCard.classList.toggle('hidden', s !== 'live');
    const local = status.reach === 'local';
    if (local !== shownLocal) {
      // Assistants in the cloud cannot reach 127.0.0.1: on this Mac only, apps on the Mac are the audience.
      shownLocal = local;
      if (local && tab === 'chat') tab = 'code';
      if (!local && tab === 'code' && s !== 'live') tab = 'chat';
    }
    chatActions.firstChild.hidden = local;
    linkHint.replaceChildren(...(local
      ? ['Seules les apps de ce Mac peuvent l’ouvrir : Claude Code, Cursor, VS Code, LM Studio, vos propres scripts. Voir ', h('b', 'Code et agents'), ' ci-dessous.']
      : ['Collez-le dans n’importe quel assistant avec votre demande — ', h('em', '« éteins toutes les lumières sauf la chambre »'), '.']));
    if (s === 'live') {
      try {
        const u = new URL(status.link);
        const [token] = u.pathname.slice(1).split('/');
        urlText.replaceChildren(h('span.url-host', u.host), h('span.url-token', `/${token.slice(0, 5)}…`));
      } catch { urlText.textContent = status.link; }
    }
    controlToggle.set(status.control !== false);
    editToggle.set(status.edit !== false);
    stopSeg.set(status.autoStop || '8h');
    undo.disabled = !status.canUndo;
    renderTab();
    renderFeed();
  }

  incoming.agentStatus = (next) => { status = next; render(); };
  setInterval(() => { if (status.state === 'live') { render(); } }, 30000);
  render();
  post('ready', {});
  window.__agent = { get status() { return status; }, set status(s) { status = s; render(); }, render };
}

// In a browser there is no native side: play its part, so the page can be designed and filmed.
function fakeNative(update) {
  let s = { state: 'off', reach: 'internet', autoStop: '8h', control: true, edit: true, activity: [], canUndo: false, tunnel: { installed: true } };
  const set = (patch) => { s = { ...s, ...patch }; update(s); };
  const log = (client, title, quiet = false) => set({ activity: [...s.activity, { time: Date.now(), client, title, ok: true, quiet }] });
  return (type, payload = {}) => {
    if (type === 'agent.start') {
      set({ state: 'starting', reach: payload.reach || s.reach });
      setTimeout(() => {
        const base = s.reach === 'local' ? 'http://127.0.0.1:7419' : 'https://quiet-harbor-lamp-meadow.trycloudflare.com';
        const link = `${base}/k3VbQ9mX2pLr8tNw4yHc0A`;
        set({ state: 'live', link, mcp: `${link}/mcp`, startedAt: Date.now(), stopsAt: s.autoStop === 'never' ? null : Date.now() + (s.autoStop === '1h' ? 1 : 8) * 3600e3 });
        log('House Control', 'Le lien est actif');
      }, 1600);
    } else if (type === 'agent.stop') {
      if (s.state === 'live') log('House Control', 'Arrêté — le lien ne fonctionne plus');
      set({ state: 'off', link: null, mcp: null });
    } else if (type === 'agent.settings') {
      set(Object.fromEntries(Object.entries(payload).filter(([, v]) => v != null)));
    } else if (type === 'agent.undo') {
      log('House Control', 'Dernière modification du plan annulée');
      set({ canUndo: false });
    } else if (type === 'agent.open') {
      window.open(payload.url, '_blank');
    }
  };
}
