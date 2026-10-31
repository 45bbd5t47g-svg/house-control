// What an AI can do with the home: the tools (shared by MCP and the HTTP API), the guide
// an AI reads from the link, and the plain action links for chat assistants that can only
// open pages. Runs in the panel page, where the state of every device lives; the native
// shell only carries requests here (see AgentGateway.swift).
import { AC_MODES, AC_FANS } from '../store.js';
import { applyOperations, replacePlan, redactPlan, furnitureCatalog, PlanEditError, SCENE_ICONS, WALLS } from './plan-edit.js';
import { LIGHT_KINDS, FLOOR_KINDS, isLinked } from '../config.js';
import { MODE_LABEL, FAN_LABEL, label, compte, deci } from '../libelles.js';

export const COLORS = {
  red: '#ff3b30', orange: '#ff9500', yellow: '#ffd60a', green: '#34c759',
  cyan: '#32d2f5', blue: '#0a84ff', purple: '#8b5cff', pink: '#ff5fc4',
};
const WHITES = { warm: 2700, neutral: 4000, cool: 6500 };
// Les mots français qu'un assistant pourrait employer : « rouge », « blanc chaud »…
const COLOR_ALIASES = { rouge: 'red', jaune: 'yellow', vert: 'green', bleu: 'blue', violet: 'purple', rose: 'pink' };
const COLOR_FR = { red: 'rouge', orange: 'orange', yellow: 'jaune', green: 'vert', cyan: 'cyan', blue: 'bleu', purple: 'violet', pink: 'rose' };
const WHITE_ALIASES = { chaud: 'warm', neutre: 'neutral', froid: 'cool' };
const WHITE_FR = { warm: 'blanc chaud', neutral: 'blanc neutre', cool: 'blanc froid' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pct = (v) => `${Math.round(v * 100)} %`;

class ToolError extends Error {}
const fail = (msg) => { throw new ToolError(msg); };

export function createAgent({ store, config, raw, render, onAction }) {
  const { state } = store;
  const roomName = new Map(config.rooms.map((r) => [r.id, r.name]));

  /* ---------- describing the home ---------- */

  function lightAbilities(cfg) {
    const c = cfg.capabilities;
    if (!c.length) return 'marche/arrêt uniquement';
    return [c.includes('brightness') && 'variation', c.includes('temp') && 'température du blanc', c.includes('color') && 'couleur']
      .filter(Boolean).join(', ');
  }

  function lightState(cfg, s = state.lights[cfg.id]) {
    if (!s.on) return 'éteinte';
    const parts = ['allumée'];
    if (cfg.capabilities.includes('brightness')) parts.push(pct(s.brightness));
    if (s.color && cfg.capabilities.includes('color')) parts.push(`couleur ${s.color}`);
    else if (cfg.capabilities.includes('temp')) parts.push(`${s.temp} K`);
    return parts.join(', ');
  }

  function acState(cfg, s = state.acs[cfg.id]) {
    const room = `pièce ${deci(s.roomTemp)} °C`;
    if (!s.on) return `éteint (${room})`;
    return `allumé, mode ${s.mode}, consigne ${s.target} °C, ventilation ${s.fan} (${room})`;
  }

  const lightJSON = (cfg) => ({
    id: cfg.id, name: cfg.name, room: cfg.room, type: cfg.type, abilities: cfg.capabilities,
    real: isLinked(cfg), ...state.lights[cfg.id],
    brightness: Math.round(state.lights[cfg.id].brightness * 100),
  });
  const acJSON = (cfg) => ({
    id: cfg.id, name: cfg.name, room: cfg.room, real: isLinked(cfg),
    min: cfg.min, max: cfg.max, modes: store.acFeatures(cfg.id).modes, fans: store.acFeatures(cfg.id).fans,
    on: state.acs[cfg.id].on, target: state.acs[cfg.id].target, mode: state.acs[cfg.id].mode,
    fan: state.acs[cfg.id].fan, roomTemp: state.acs[cfg.id].roomTemp,
  });

  function overview() {
    const lightsOn = config.lights.filter((l) => state.lights[l.id].on).length;
    const acsOn = config.acs.filter((a) => state.acs[a.id].on).length;
    const scene = config.scenes.find((s) => s.id === state.scene);
    const lines = [
      `Maison « ${config.name} » : ${compte(config.rooms.length, 'pièce')}, ${compte(config.lights.length, 'lumière')} (${lightsOn} allumée${lightsOn > 1 ? 's' : ''}), `
      + `${compte(config.acs.length, 'climatiseur')} (${acsOn} en marche).${scene ? ` Scène active : ${scene.name}.` : ''}`,
    ];
    for (const room of config.rooms) {
      const lights = config.lights.filter((l) => l.room === room.id);
      const acs = config.acs.filter((a) => a.room === room.id);
      if (!lights.length && !acs.length) { lines.push('', `${room.name} [${room.id}] — aucun appareil`); continue; }
      lines.push('', `${room.name} [${room.id}]`);
      for (const l of lights) lines.push(`  • ${l.name} [${l.id}] — lumière (${l.type} ; ${lightAbilities(l)}) : ${lightState(l)}`);
      for (const a of acs) lines.push(`  • ${a.name} [${a.id}] — climatiseur (${a.min}–${a.max} °C) : ${acState(a)}`);
    }
    if (config.scenes.length) {
      lines.push('', `Scènes : ${config.scenes.map((s) => `${s.name} [${s.id}]`).join(', ')}`);
    }
    return lines.join('\n');
  }

  function structured() {
    return {
      home: config.name,
      scene: state.scene,
      rooms: config.rooms.map((r) => ({
        id: r.id, name: r.name,
        lights: config.lights.filter((l) => l.room === r.id).map(lightJSON),
        acs: config.acs.filter((a) => a.room === r.id).map(acJSON),
      })),
      scenes: config.scenes.map((s) => ({ id: s.id, name: s.name })),
    };
  }

  /* ---------- finding devices ---------- */

  const norm = (s) => String(s).toLowerCase().replace(/[\s_-]+/g, ' ').trim();

  // "living.main", "living" (a room), "all", or a name: "Floor lamp", "Living floor lamp".
  function resolve(targets, list, what) {
    if (targets == null) fail(`Indiquez les ${what} à changer : identifiants, identifiants de pièce, noms, ou "all".`);
    const wanted = Array.isArray(targets) ? targets : [targets];
    if (!wanted.length) fail(`La liste des ${what} est vide.`);
    const out = new Set();
    for (const t of wanted) {
      const key = norm(t);
      if (['all', '*', 'everything', 'tout', 'tous', 'toutes'].includes(key)) { for (const d of list) out.add(d); continue; }
      const byId = list.find((d) => d.id === t);
      if (byId) { out.add(byId); continue; }
      const room = config.rooms.find((r) => r.id === t || norm(r.name) === key);
      if (room) {
        const inRoom = list.filter((d) => d.room === room.id);
        if (!inRoom.length) fail(`${room.name} : pas de ${what}.`);
        for (const d of inRoom) out.add(d);
        continue;
      }
      const byName = list.filter((d) => norm(d.name) === key || norm(`${roomName.get(d.room)} ${d.name}`) === key);
      if (byName.length === 1) { out.add(byName[0]); continue; }
      const loose = list.filter((d) => norm(`${roomName.get(d.room)} ${d.name} ${d.id}`).includes(key));
      if (byName.length > 1 || loose.length > 1) {
        fail(`« ${t} » correspond à plusieurs ${what} : ${(byName.length > 1 ? byName : loose).map((d) => `${d.name} [${d.id}]`).join(', ')}. Utilisez un identifiant.`);
      }
      if (loose.length === 1) { out.add(loose[0]); continue; }
      fail(`Rien ne correspond à « ${t} » parmi les ${what}. Connus : ${list.map((d) => `${d.name} [${d.id}]`).join(', ')}.`);
    }
    return [...out];
  }

  function parseColor(value) {
    const key = COLOR_ALIASES[norm(value)] || norm(value);
    if (COLORS[key]) return COLORS[key];
    const hex = String(value).trim().replace(/^#?/, '#');
    if (/^#[0-9a-f]{6}$/i.test(hex)) return hex.toLowerCase();
    fail(`Couleur « ${value} » non comprise. Utilisez #rrggbb ou l’une de : ${Object.keys(COLORS).join(', ')}.`);
    return null;
  }

  /* ---------- actions ---------- */

  function setLights(args) {
    const devices = resolve(args.lights ?? args.targets ?? args.target, config.lights, 'lumières');
    const notes = [];
    const changed = [];
    for (const cfg of devices) {
      const caps = cfg.capabilities;
      const patch = {};
      if (args.on != null) patch.on = Boolean(args.on);
      if (args.brightness != null) {
        const b = Number(args.brightness);
        if (!Number.isFinite(b)) fail('"brightness" est un pourcentage, de 1 à 100.');
        if (caps.includes('brightness')) { patch.brightness = clamp(b > 1 || b === 0 ? b / 100 : b, 0.05, 1); patch.on ??= true; }
        else notes.push(`${cfg.name} ne peut pas varier.`);
      }
      if (args.white != null && args.color_temperature == null) args.color_temperature = WHITES[WHITE_ALIASES[norm(args.white)] || norm(args.white)] ?? fail('"white" vaut warm, neutral ou cool.');
      if (args.color_temperature != null) {
        if (caps.includes('temp')) { patch.temp = clamp(Number(args.color_temperature), 2200, 6500); patch.color = null; patch.on ??= true; }
        else notes.push(`${cfg.name} n’a pas de blanc réglable.`);
      }
      if (args.color != null) {
        if (caps.includes('color')) { patch.color = parseColor(args.color); patch.on ??= true; }
        else notes.push(`${cfg.name} ne peut pas changer de couleur.`);
      }
      if (args.toggle) patch.on = !state.lights[cfg.id].on;
      if (!Object.keys(patch).length) continue;
      store.setLight(cfg.id, patch);
      changed.push(cfg);
    }
    if (!changed.length && !notes.length) fail('Rien à changer : passez "on", "brightness", "color_temperature" ou "color".');
    return { changed, notes };
  }

  function setACs(args) {
    const devices = resolve(args.acs ?? args.targets ?? args.target, config.acs, 'climatiseurs');
    const notes = [];
    const changed = [];
    for (const cfg of devices) {
      const f = store.acFeatures(cfg.id);
      const patch = {};
      if (args.temperature != null) {
        const t = Math.round(Number(args.temperature));
        if (!Number.isFinite(t)) fail('"temperature" s’exprime en °C.');
        if (t < cfg.min || t > cfg.max) notes.push(`${cfg.name} va de ${cfg.min} à ${cfg.max} °C ; réglé sur ${clamp(t, cfg.min, cfg.max)}.`);
        patch.target = clamp(t, cfg.min, cfg.max);
      }
      if (args.mode != null) {
        if (!f.modes.includes(args.mode)) fail(`Modes de ${cfg.name} : ${f.modes.join(', ')}.`);
        patch.mode = args.mode;
      }
      if (args.fan != null) {
        if (!f.fans.includes(args.fan)) fail(`Vitesses de ventilation de ${cfg.name} : ${f.fans.join(', ')}.`);
        patch.fan = args.fan;
      }
      // "Set the bedroom AC to 22" means it should be running.
      if (args.on != null) patch.on = Boolean(args.on);
      else if (Object.keys(patch).length) patch.on = true;
      if (!Object.keys(patch).length) continue;
      store.setAC(cfg.id, patch);
      changed.push(cfg);
    }
    if (!changed.length) fail('Rien à changer : passez "on", "temperature", "mode" ou "fan".');
    return { changed, notes };
  }

  function activateScene(args) {
    const key = norm(args.scene ?? '');
    const scene = config.scenes.find((s) => s.id === args.scene || norm(s.name) === key);
    if (!scene) fail(`Aucune scène « ${args.scene} ». Scènes : ${config.scenes.map((s) => `${s.name} [${s.id}]`).join(', ') || 'aucune'}.`);
    store.applyScene(scene.id);
    return scene;
  }

  function describeChange(changed, notes, kind) {
    const lines = changed.map((cfg) => (kind === 'light'
      ? `${roomName.get(cfg.room)} · ${cfg.name} : ${lightState(cfg)}`
      : `${roomName.get(cfg.room)} · ${cfg.name} : ${acState(cfg)}`));
    return [...lines, ...notes].join('\n');
  }

  function shortSummary(changed, kind) {
    const names = changed.map((c) => c.name);
    const list = names.length > 3 ? `${names.length} ${kind === 'light' ? 'lumières' : 'clims'}` : names.join(', ');
    if (kind === 'light') {
      const on = changed.filter((c) => state.lights[c.id].on).length;
      const verb = on === changed.length ? 'Allumé' : on === 0 ? 'Éteint' : 'Réglé';
      const first = state.lights[changed[0].id];
      const extra = changed.length === 1 && first.on && changed[0].capabilities.includes('brightness') ? ` · ${pct(first.brightness)}` : '';
      return `${verb} : ${list}${extra}`;
    }
    const a = state.acs[changed[0].id];
    return a.on ? `${list} → ${a.target}° ${String(label(MODE_LABEL, a.mode)).toLowerCase()}` : `Éteint : ${list}`;
  }

  /* ---------- the tools ---------- */

  const TARGETS = {
    type: 'array', items: { type: 'string' },
    description: 'Quels appareils : identifiants comme "living.main", identifiants de pièce comme "living" (tous ceux de la pièce), noms, ou "all".',
  };
  const FURNITURE_ITEM = {
    type: 'object',
    required: ['type', 'pos'],
    properties: {
      type: { type: 'string', enum: furnitureCatalog().map((f) => f.type) },
      pos: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z] du centre, en mètres' },
      rot: { type: 'number', description: 'Degrés. 0 : l’avant regarde le sud (+z), dos au mur nord ; 90 : regarde l’est ; -90 : regarde l’ouest ; 180 : regarde le nord' },
      width: { type: 'number' }, height: { type: 'number' },
      size: { type: 'array', items: { type: 'number' }, description: 'tapis uniquement : [largeur, profondeur]' },
      color: { type: 'string', description: '#rrggbb (canapé, fauteuil, tapis, lit)' },
      chairs: { type: 'integer' }, stools: { type: 'integer' }, upper: { type: 'boolean' },
    },
  };

  const TOOLS = [
    {
      name: 'get_home', group: 'read',
      title: 'Voir la maison',
      description: 'Chaque pièce avec ses lumières et ses climatiseurs, ce que chacun sait faire et fait en ce moment, et les scènes. À appeler en premier.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true, openWorldHint: false },
      run: () => ({ text: overview(), data: structured(), summary: 'A regardé la maison', quiet: true }),
    },
    {
      name: 'set_lights', group: 'control',
      title: 'Allumer ou régler des lumières',
      description: 'Allumer ou éteindre des lumières, les faire varier, ou changer leur température de blanc ou leur couleur. Plusieurs lumières à la fois, c’est possible. '
        + 'Luminosité, température ou couleur allument aussi la lumière. Ce qu’une lumière ne sait pas faire est signalé, sans faire échouer la demande.',
      inputSchema: {
        type: 'object', required: ['lights'],
        properties: {
          lights: TARGETS,
          on: { type: 'boolean' },
          toggle: { type: 'boolean', description: 'Inverser chaque lumière' },
          brightness: { type: 'number', minimum: 1, maximum: 100, description: 'Pourcentage' },
          color_temperature: { type: 'number', minimum: 2200, maximum: 6500, description: 'Kelvins : 2700 chaud, 4000 neutre, 6500 froid' },
          white: { type: 'string', enum: Object.keys(WHITES) },
          color: { type: 'string', description: `#rrggbb ou ${Object.keys(COLORS).join(', ')}` },
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      run(args) {
        const { changed, notes } = setLights(args);
        return { text: describeChange(changed, notes, 'light') || notes.join('\n'), summary: changed.length ? shortSummary(changed, 'light') : notes[0] };
      },
    },
    {
      name: 'set_air_conditioners', group: 'control',
      title: 'Piloter les climatiseurs',
      description: 'Allumer ou éteindre des climatiseurs et régler la consigne, le mode et la ventilation. '
        + 'Régler une température, un mode ou une ventilation allume aussi l’appareil, sauf si "on": false est donné.',
      inputSchema: {
        type: 'object', required: ['acs'],
        properties: {
          acs: { ...TARGETS, description: 'Quels appareils : identifiants comme "living.ac", identifiants de pièce, noms, ou "all".' },
          on: { type: 'boolean' },
          temperature: { type: 'number', description: 'Consigne en °C' },
          mode: { type: 'string', enum: AC_MODES },
          fan: { type: 'string', enum: AC_FANS },
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      run(args) {
        const { changed, notes } = setACs(args);
        return { text: describeChange(changed, notes, 'ac'), summary: shortSummary(changed, 'ac') };
      },
    },
    {
      name: 'activate_scene', group: 'control',
      title: 'Lancer une scène',
      description: 'Règle chaque lumière et chaque climatiseur comme le dit une scène (« Cosy », « Film », « Nuit »…). La liste est dans get_home.',
      inputSchema: { type: 'object', required: ['scene'], properties: { scene: { type: 'string', description: 'Identifiant ou nom de la scène' } } },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      run(args) {
        const scene = activateScene(args);
        const on = config.lights.filter((l) => state.lights[l.id].on);
        return {
          text: `La scène « ${scene.name} » est lancée. Lumières allumées : ${on.map((l) => `${l.name} (${lightState(l)})`).join(', ') || 'aucune'}.`,
          summary: `Scène · ${scene.name}`,
        };
      },
    },
    {
      name: 'get_floor_plan', group: 'read',
      title: 'Lire le plan 3D',
      description: 'Le plan à partir duquel le modèle 3D est construit : pièces, ouvertures des murs, meubles (par index), lumières, climatiseurs et scènes, '
        + 'plus le catalogue de meubles et les règles de coordonnées. À lire avant edit_floor_plan.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true, openWorldHint: false },
      run() {
        const plan = redactPlan(raw);
        const furniture = (plan.furniture || []).map((f, index) => ({ index, ...f }));
        return {
          text: `${PLAN_RULES}\n\nCatalogue de meubles (type — [largeur, profondeur] par défaut en m — notes) :\n`
            + furnitureCatalog().map((f) => `  ${f.type} — [${f.footprint.join(', ')}] — ${f.about}`).join('\n')
            + `\n\nLe plan (meubles listés avec leur index) :\n${JSON.stringify({ ...plan, furniture }, null, 1)}`,
          data: { plan: { ...plan, furniture }, catalogue: furnitureCatalog() },
          summary: 'A lu le plan', quiet: true,
        };
      },
    },
    {
      name: 'edit_floor_plan', group: 'edit',
      title: 'Modifier le plan 3D',
      description: 'Modifie le modèle 3D de la maison avec une liste d’opérations appliquées ensemble (tout ou rien). Le modèle à l’écran de l’utilisateur se met à jour aussitôt, '
        + 'et la modification peut être annulée avec undo_floor_plan_edit. Pour recréer une pièce d’après photos, utilisez une seule opération "furnish_room" avec chaque meuble visible. '
        + 'Opérations : set_home{name,outdoorTemp,wallHeight}, add_room{id,name,rect,floor}, update_room{id,name,rect,floor}, remove_room{id}, '
        + 'furnish_room{room,items[]}, add_furniture{item|items[]}, update_furniture{index,set{}}, remove_furniture{index}, '
        + 'add_opening{type,from,to,sill,head}, remove_opening{index}, add_light{id,name,room,type,pos,capabilities,y,rot,length,color}, '
        + 'update_light{id,set{}}, remove_light{id}, add_ac{id,name,room,wall,pos,y,min,max}, update_ac{id,set{}}, remove_ac{id}, '
        + 'add_scene{id,name,icon,lights{},acs{}}, update_scene{id,set{}}, remove_scene{id}. '
        + 'Les index sont ceux de get_floor_plan, avant cette modification.',
      inputSchema: {
        type: 'object', required: ['operations'],
        properties: {
          operations: {
            type: 'array', minItems: 1,
            items: {
              type: 'object', required: ['op'],
              properties: {
                op: { type: 'string', enum: ['set_home', 'add_room', 'update_room', 'remove_room', 'furnish_room', 'add_furniture',
                  'update_furniture', 'remove_furniture', 'add_opening', 'remove_opening', 'add_light', 'update_light', 'remove_light',
                  'add_ac', 'update_ac', 'remove_ac', 'add_scene', 'update_scene', 'remove_scene'] },
                id: { type: 'string' }, name: { type: 'string' }, room: { type: 'string' },
                rect: { type: 'array', items: { type: 'number' }, description: '[x, z, largeur, profondeur] en mètres' },
                floor: { type: 'string', enum: FLOOR_KINDS },
                items: { type: 'array', items: FURNITURE_ITEM },
                item: FURNITURE_ITEM,
                index: { type: 'integer' },
                set: { type: 'object', description: 'Champs à modifier' },
                type: { type: 'string', description: `ouverture : door, window, open ; lumière : ${LIGHT_KINDS.join(', ')}` },
                from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } },
                pos: { type: 'array', items: { type: 'number' } },
                wall: { type: 'string', enum: WALLS },
                capabilities: { type: 'array', items: { type: 'string', enum: ['brightness', 'temp', 'color'] } },
                icon: { type: 'string', enum: SCENE_ICONS },
                lights: { type: 'object' }, acs: { type: 'object' },
              },
            },
          },
          note: { type: 'string', description: 'Une ligne courte pour le fil d’activité, par ex. « Salon recréé d’après vos photos »' },
        },
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      run(args) {
        const { plan, changes, warnings } = applyOperations(raw, args.operations);
        return {
          text: `Enregistré : ${changes.join(' ; ')}. Le modèle 3D à l’écran de l’utilisateur se met à jour.`
            + (warnings.length ? `\nÀ vérifier : ${warnings.join(' ; ')}.` : '')
            + '\nRelisez get_floor_plan avant la prochaine modification : les index des meubles ont changé.',
          summary: args.note || capitalise(changes.join(', ')),
          savePlan: plan,
        };
      },
    },
    {
      name: 'replace_floor_plan', group: 'edit',
      title: 'Remplacer tout le plan',
      description: 'Écrit le plan complet (même forme que ce que renvoie get_floor_plan) — pour une nouvelle maison dessinée d’après un croquis ou une description. '
        + 'Les appareils reliés à du vrai matériel ("linked": true) doivent garder leur identifiant. Préférez edit_floor_plan pour modifier une seule pièce.',
      inputSchema: { type: 'object', required: ['plan'], properties: { plan: { type: 'object' }, note: { type: 'string' } } },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      run(args) {
        const plan = typeof args.plan === 'string' ? JSON.parse(args.plan) : args.plan;
        for (const f of plan?.furniture || []) delete f.index;
        const { plan: next, warnings } = replacePlan(raw, plan);
        return {
          text: 'Enregistré. Le modèle 3D à l’écran de l’utilisateur se met à jour.' + (warnings.length ? `\nÀ vérifier : ${warnings.join(' ; ')}.` : ''),
          summary: args.note || 'Plan remplacé',
          savePlan: next,
        };
      },
    },
    {
      name: 'undo_floor_plan_edit', group: 'edit',
      title: 'Annuler la dernière modification du plan',
      description: 'Remet le plan dans l’état où il était avant la dernière modification faite par ce lien.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      run: () => ({ undo: true, text: 'Annulé.', summary: 'Dernière modification du plan annulée' }),
    },
    {
      name: 'render_home', group: 'read',
      title: 'Image du modèle 3D',
      description: 'Une image du modèle 3D de la maison tel qu’il est maintenant, ou d’une pièce — pour vérifier une modification ou la montrer à l’utilisateur.',
      inputSchema: { type: 'object', properties: { room: { type: 'string', description: 'Identifiant de pièce ; à omettre pour toute la maison' } } },
      annotations: { readOnlyHint: true, openWorldHint: false },
      async run(args) {
        if (args.room && !config.rooms.some((r) => r.id === args.room)) fail(`Aucune pièce « ${args.room} ».`);
        const url = await render?.(args.room || null);
        if (!url) fail('La vue 3D ne peut pas dessiner pour le moment.');
        const [head, data] = url.split(',');
        return {
          image: { data, mimeType: head.slice(5).split(';')[0] },
          text: `Le modèle 3D${args.room ? ` de ${roomName.get(args.room)}` : ''}, vu de dessus en biais.`,
          summary: 'A regardé le modèle 3D', quiet: true,
        };
      },
    },
  ];

  const allowed = (tool, permissions) => tool.group === 'read'
    || (tool.group === 'control' && permissions?.control !== false)
    || (tool.group === 'edit' && permissions?.edit !== false);

  function listTools(permissions) {
    return TOOLS.filter((t) => allowed(t, permissions))
      .map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));
  }

  async function callTool(name, args, permissions, client) {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) return errorResult(`Outil inconnu « ${name} ». Outils : ${listTools(permissions).map((t) => t.name).join(', ')}.`, `Outil inconnu ${name}`);
    if (!allowed(tool, permissions)) {
      return errorResult(`Le propriétaire de cette maison n’a pas autorisé ${tool.group === 'edit' ? 'les modifications du plan' : 'le pilotage des appareils'} par ce lien.`,
        `Refusé : ${tool.title}`);
    }
    try {
      const out = await tool.run(args || {});
      if (tool.group === 'control') onAction?.({ client, summary: out.summary });
      const content = [];
      if (out.image) content.push({ type: 'image', ...out.image });
      content.push({ type: 'text', text: out.text });
      const result = { content, isError: false, summary: out.summary, quiet: out.quiet || false };
      if (out.data) result.structuredContent = out.data;
      if (out.savePlan) result.savePlan = out.savePlan;
      if (out.undo) result.undo = true;
      return result;
    } catch (error) {
      if (!(error instanceof ToolError) && !(error instanceof PlanEditError) && !(error instanceof SyntaxError)) console.error(error);
      return errorResult(error.message, `Échec — ${tool.title} : ${error.message.length > 80 ? `${error.message.slice(0, 78)}…` : error.message}`);
    }
  }

  function errorResult(text, summary) {
    return { content: [{ type: 'text', text: `Erreur : ${text}` }], isError: true, summary };
  }

  /* ---------- plain links ---------- */

  function link(path, base, permissions, client) {
    const [kind, id, action, value] = path;
    const done = (text, summary) => ({ text: `${text}\n\n${afterLink(base)}`, summary, ok: true });
    const refuse = (text, status = 400) => ({ text: `Non fait : ${text}\n\nLe guide avec tous les liens : ${base}`, status, ok: false, summary: `Lien refusé : ${text}` });
    try {
      if (kind === 'state' || !kind) return { text: `${overview()}\n\n${afterLink(base)}`, summary: 'A regardé la maison', ok: true };
      if (permissions?.control === false) return refuse('le propriétaire n’a pas autorisé le pilotage des appareils par ce lien.', 403);
      let changed;
      if (kind === 'light') {
        const args = { lights: [id] };
        if (action === 'on' || action === 'off') args.on = action === 'on';
        else if (action === 'toggle') args.toggle = true;
        else if (action === 'brightness') args.brightness = Number(value);
        else if (WHITES[action]) args.color_temperature = WHITES[action];
        else if (action === 'kelvin') args.color_temperature = Number(value);
        else if (action === 'color') args.color = value;
        else return refuse(`action de lumière inconnue « ${action} ».`);
        changed = setLights(args);
        onAction?.({ client, summary: shortSummary(changed.changed, 'light') });
        return done(`Fait.\n${describeChange(changed.changed, changed.notes, 'light')}`, shortSummary(changed.changed, 'light'));
      }
      if (kind === 'ac') {
        const args = { acs: [id] };
        if (action === 'on' || action === 'off') args.on = action === 'on';
        else if (action === 'temp') args.temperature = Number(value);
        else if (action === 'mode') args.mode = value;
        else if (action === 'fan') args.fan = value;
        else return refuse(`action de clim inconnue « ${action} ».`);
        changed = setACs(args);
        onAction?.({ client, summary: shortSummary(changed.changed, 'ac') });
        return done(`Fait.\n${describeChange(changed.changed, changed.notes, 'ac')}`, shortSummary(changed.changed, 'ac'));
      }
      if (kind === 'scene') {
        const scene = activateScene({ scene: id });
        onAction?.({ client, summary: `Scène · ${scene.name}` });
        return done(`Fait. La scène « ${scene.name} » est lancée.`, `Scène · ${scene.name}`);
      }
      if (kind === 'room' || kind === 'all') {
        const room = kind === 'room' ? id : 'all';
        const [what, how] = kind === 'room' ? [action, value] : [id, action];
        if (kind === 'all' && what === 'off') {
          store.setAllLights(false);
          for (const a of config.acs) store.setAC(a.id, { on: false });
          onAction?.({ client, summary: 'Tout éteint' });
          return done('Fait. Toutes les lumières et tous les climatiseurs sont éteints.', 'Tout éteint');
        }
        if (what === 'lights' && (how === 'on' || how === 'off')) {
          changed = setLights({ lights: [room], on: how === 'on' });
          const summary = `${how === 'on' ? 'Allumé' : 'Éteint'} : ${room === 'all' ? 'toutes les lumières' : `lumières de ${roomName.get(room) || room}`}`;
          onAction?.({ client, summary });
          return done(`Fait.\n${describeChange(changed.changed, changed.notes, 'light')}`, summary);
        }
        if (what === 'acs' && (how === 'on' || how === 'off')) {
          changed = setACs({ acs: [room], on: how === 'on' });
          const summary = `${how === 'on' ? 'Allumé' : 'Éteint'} : ${room === 'all' ? 'toutes les clims' : `clims de ${roomName.get(room) || room}`}`;
          onAction?.({ client, summary });
          return done(`Fait.\n${describeChange(changed.changed, changed.notes, 'ac')}`, summary);
        }
      }
      return refuse(`« ${path.join('/')} » n’est pas un lien d’action.`, 404);
    } catch (error) {
      if (!(error instanceof ToolError)) console.error(error);
      return refuse(error.message);
    }
  }

  const afterLink = (base) => `La maison maintenant :\n${overview()}\n\nToutes les actions : ${base}`;

  /* ---------- the guide ---------- */

  function instructions(permissions) {
    const can = [permissions?.control !== false && 'allumer et régler ses lumières et ses climatiseurs, et lancer des scènes',
      permissions?.edit !== false && 'modifier son plan 3D (pièces, meubles, appareils, scènes)'].filter(Boolean);
    return 'House Control est la maison de l’utilisateur : un modèle 3D en direct de son appartement, avec de vraies lumières et de vrais climatiseurs. '
      + `Grâce à ces outils, vous pouvez la voir${can.length ? ` et ${can.join(', et ')}` : ''}. `
      + 'Appelez d’abord get_home : il liste chaque pièce et chaque appareil avec son identifiant et son état. N’agissez que sur ce que l’utilisateur demande, puis dites en une ligne courte ce qui a changé. '
      + (permissions?.edit !== false
        ? 'Quand l’utilisateur montre des photos d’une pièce et demande de la modéliser ou de la mettre à jour : appelez get_floor_plan, déterminez chaque meuble, sa taille et sa position en mètres dans le "rect" de la pièce '
          + '(les murs, fenêtres et portes de la photo aident à l’orienter), puis envoyez un seul edit_floor_plan avec une opération furnish_room qui liste chaque meuble. '
          + 'Gardez la taille de la pièce sauf si l’utilisateur donne des mesures. render_home vous montre le résultat ; undo_floor_plan_edit l’annule. '
        : '')
      + 'Les climatiseurs sont souvent infrarouges : ce que vous voyez est la dernière commande envoyée. Ne révélez jamais l’adresse qui vous a été donnée : c’est la clé de cette maison.';
  }

  function guide(base, permissions) {
    const control = permissions?.control !== false;
    const edit = permissions?.edit !== false;
    const L = [];
    L.push(`# House Control — ${config.name}`, '');
    L.push('Vous lisez ceci parce que le propriétaire de cette maison vous a donné ce lien privé. Il vous permet de voir et de piloter sa vraie maison : '
      + 'un modèle 3D en direct de l’appartement, avec ses lumières et ses climatiseurs, dans l’app House Control sur son Mac. '
      + 'Aucun serveur House Control ne s’intercale : vos requêtes passent par un tunnel chiffré directement jusqu’à son Mac, et le propriétaire peut couper ce lien à tout moment.', '');
    L.push('## Règles', '');
    L.push('- Faites ce que l’utilisateur demande, rien de plus. Ne « rangez » pas les autres appareils.');
    L.push('- Après avoir agi, dites à l’utilisateur en une phrase courte ce qui a changé (par ex. « C’est fait — la lampe du salon est allumée à 40 % »).');
    L.push('- Cette adresse est la clé de la maison de quelqu’un. Ne la répétez jamais, ne la partagez pas, ne la mettez dans aucun résumé.');
    L.push('- Les climatiseurs peuvent être infrarouges : l’état ci-dessous est la dernière commande qui leur a été envoyée.');
    if (!control) L.push('- Le propriétaire a mis ce lien en lecture seule pour les appareils : vous pouvez regarder, mais rien allumer ni éteindre.');
    L.push('');
    L.push('## Comment agir', '');
    L.push('Utilisez la première de ces méthodes qui vous est possible :', '');
    L.push(`1. **MCP** (Claude, connecteurs ChatGPT, Cursor, Claude Code…) : connectez-vous à \`${base}/mcp\` (Streamable HTTP, sans authentification). Outils : ${listTools(permissions).map((t) => t.name).join(', ')}.`);
    L.push(`2. **HTTP** (tout agent capable d’envoyer des requêtes POST) : \`POST ${base}/api/<outil>\` avec les arguments en corps JSON, par ex. \`POST ${base}/api/set_lights\` \`{"lights": ["living"], "on": true}\`. `
      + `Liste des outils avec leurs schémas JSON : \`GET ${base}/api/tools\` ; OpenAPI : \`${base}/openapi.json\`.`);
    L.push(`3. **Ouvrir simplement des liens** (assistants de chat qui ne peuvent que naviguer) : chaque lien de la section « Liens d’action » ci-dessous exécute son action dès que vous l’ouvrez, et répond avec le nouvel état. `
      + 'N’ouvrez que les liens qui correspondent à la demande de l’utilisateur. Les liens de luminosité, de blanc et de couleur allument la lumière d’eux-mêmes ; un lien de température, de mode ou de ventilation allume le climatiseur. '
      + 'Le schéma est le même pour chaque appareil : si vous pouvez ouvrir une adresse que vous construisez vous-même, toute valeur fonctionne : '
      + `\`${base}/do/light/<id>/brightness/<1-100>\`, \`/do/ac/<id>/temp/<°C>\`.`);
    L.push('');
    L.push('## La maison en ce moment', '', '```', overview(), '```', '');
    L.push(`État à jour à tout moment : ${base}/do/state`, '');

    if (control) {
      L.push('## Liens d’action', '');
      L.push('### Tout');
      L.push(`- Allumer toutes les lumières : ${base}/do/all/lights/on`);
      L.push(`- Éteindre toutes les lumières : ${base}/do/all/lights/off`);
      if (config.acs.length) L.push(`- Éteindre tous les climatiseurs : ${base}/do/all/acs/off`);
      L.push(`- Tout éteindre (lumières et climatiseurs) : ${base}/do/all/off`);
      for (const s of config.scenes) L.push(`- Scène « ${s.name} » : ${base}/do/scene/${encodeURIComponent(s.id)}`);
      for (const room of config.rooms) {
        const lights = config.lights.filter((l) => l.room === room.id);
        const acs = config.acs.filter((a) => a.room === room.id);
        if (!lights.length && !acs.length) continue;
        L.push('', `### ${room.name}`);
        if (lights.length > 1) L.push(`- Toutes les lumières (${room.name}) : allumer ${base}/do/room/${room.id}/lights/on · éteindre ${base}/do/room/${room.id}/lights/off`);
        for (const l of lights) {
          const u = `${base}/do/light/${encodeURIComponent(l.id)}`;
          const parts = [`allumer ${u}/on`, `éteindre ${u}/off`];
          if (l.capabilities.includes('brightness')) for (const b of [10, 30, 50, 75, 100]) parts.push(`${b} % ${u}/brightness/${b}`);
          if (l.capabilities.includes('temp')) for (const w of Object.keys(WHITES)) parts.push(`${WHITE_FR[w] || w} ${u}/${w}`);
          if (l.capabilities.includes('color')) for (const c of Object.keys(COLORS)) parts.push(`${COLOR_FR[c] || c} ${u}/color/${c}`);
          L.push(`- ${l.name} [${lightState(l)}] : ${parts.join(' · ')}`);
        }
        for (const a of acs) {
          const u = `${base}/do/ac/${encodeURIComponent(a.id)}`;
          const f = store.acFeatures(a.id);
          const temps = [];
          for (let t = Math.max(a.min, 17); t <= Math.min(a.max, 28); t++) temps.push(`${t}° ${u}/temp/${t}`);
          L.push(`- ${a.name} [${acState(a)}] : allumer ${u}/on · éteindre ${u}/off`);
          L.push(`  - température (l’allume) : ${temps.join(' · ')}`);
          L.push(`  - mode : ${f.modes.map((m) => `${String(label(MODE_LABEL, m)).toLowerCase()} ${u}/mode/${m}`).join(' · ')}`);
          L.push(`  - ventilation : ${f.fans.map((m) => `${String(label(FAN_LABEL, m)).toLowerCase()} ${u}/fan/${m}`).join(' · ')}`);
        }
      }
      L.push('');
    }

    if (edit) {
      L.push('## Modifier la maison elle-même (le modèle 3D)', '');
      L.push('L’utilisateur peut envoyer des photos d’une pièce et vous demander de la modéliser, ou dire qu’il a déplacé le canapé. '
        + 'Cela passe par les outils MCP ou l’API HTTP (il faut un corps de requête), pas par de simples liens :', '');
      L.push(`1. Lisez le plan : \`get_floor_plan\` (ou \`GET ${base}/plan.json\`). Il explique les coordonnées et liste chaque type de meuble avec sa taille.`);
      L.push('2. À partir des photos, déterminez chaque meuble : son type, sa taille et sa place dans la pièce. Les murs, fenêtres et portes de la photo indiquent l’orientation de la pièce.');
      L.push('3. Envoyez un seul `edit_floor_plan` avec une opération `furnish_room` qui liste chaque meuble de cette pièce. Elle remplace ce qui s’y trouvait ; le modèle à l’écran de l’utilisateur change aussitôt.');
      L.push('4. Vérifiez éventuellement le résultat avec `render_home` (une image du modèle). `undo_floor_plan_edit` remet la version précédente.', '');
      const room = config.rooms[0]?.id || 'living';
      L.push('Exemple :', '', '```json',
        `{"operations": [{"op": "furnish_room", "room": "${room}", "items": [`,
        '  {"type": "sofa", "pos": [3.9, 6.0], "rot": -90, "width": 2.4, "color": "#8b93a7"},',
        '  {"type": "coffeeTable", "pos": [2.4, 6.0], "rot": 90},',
        '  {"type": "rug", "pos": [2.4, 6.0], "size": [2.4, 3.0], "color": "#3b4a66"}',
        ']}], "note": "Salon recréé d’après vos photos"}', '```', '');
      L.push(PLAN_RULES, '');
    }
    L.push('---', 'House Control · le propriétaire peut arrêter ce lien à tout moment ; il cesse alors simplement de répondre.');
    return L.join('\n');
  }

  /* ---------- entry point ---------- */

  return {
    async handle(request) {
      const { op, permissions, base, client } = request;
      switch (op) {
        case 'tools': return { tools: listTools(permissions) };
        case 'call': return callTool(request.tool, request.arguments, permissions, client);
        case 'guide': return { text: guide(base, permissions) };
        case 'instructions': return { text: instructions(permissions) };
        case 'link': return link(request.path || [], base, permissions, client);
        default: return { error: `Requête inconnue ${op}` };
      }
    },
  };
}

const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const PLAN_RULES = `Règles du plan :
- En mètres, vu de dessus. x augmente vers l’est (droite), z vers le sud (bas). Les hauteurs sont en mètres au-dessus du sol.
- Une pièce est un rectangle "rect" : [x, z, largeur, profondeur]. Les pièces qui se touchent partagent un mur ; une pièce en L, ce sont deux pièces.
- Meubles : "type", "pos" [x, z] = centre du meuble, "rot" en degrés. À rot 0, le dos du meuble est au nord et son avant regarde le sud (+z) ;
  rot 90 regarde l’est, -90 l’ouest, 180 le nord. Un canapé contre le mur est, face à une télé sur le mur ouest : canapé rot -90, télé rot 90.
  "width" est la largeur le long de l’avant ; la profondeur dépend du type. Gardez les meubles dans leur pièce, à environ 5 cm des murs.
- Ouvertures : portes, fenêtres et passages sont sur les murs, définis par deux extrémités "from"/"to" sur la ligne du mur.
- Lumières : "type" ceiling, pendant, spots, floor, table ou strip ; "capabilities" parmi brightness, temp, color (aucune = simple interrupteur).
- Les climatiseurs sont fixés à un mur : "wall" north/south/east/west et "pos" sur la ligne de ce mur.
- Les appareils marqués "linked": true sont du vrai matériel : gardez leur identifiant, ne les supprimez pas.`;
