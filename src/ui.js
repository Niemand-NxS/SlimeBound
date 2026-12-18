// Menüs: Charakter und Dorf-Panels (Händler, Schmiede, Magierturm, Gilde, Taverne, Portal). DOM-Schicht, keine Spiellogik.
import { RARITY, SLOTS, SLOT_KEYS, ABIL, MAX_INV, SLIMES, ANOMALIES } from './game/data.js';
import { describe, itemValue } from './game/items.js';
import { xpNeed, sizeName, ownedAbilities, rankOf, ultOf, spendPoint, equipItem, unequipItem, sellItem, setAbility, setSlime, MAX_LEVEL } from './game/char.js';
import { refreshStats } from './game/sim.js';
import { THEMES } from './game/theme.js';
import * as town from './game/town.js';

const ATTR = { str: 'Stärke', vit: 'Vitalität', agi: 'Gewandtheit', mag: 'Magie' };
const ATTR_INFO = { str: '+5 % Nahkampfschaden', vit: '+5 Leben', agi: '+0,5 % Krit, schneller, kürzere Rollpause', mag: '+5 % Fähigkeitsschaden' };
const NPC_PANEL = { schmied: 'smith', haendler: 'shop', magierin: 'mage', gilde: 'guild', wirt: 'tavern' };
const PANEL_TITLE = { char: 'Held', smith: 'Schmiede', shop: 'Händler', mage: 'Magierturm', guild: 'Abenteurergilde', tavern: 'Taverne', portal: 'Portalplatz' };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function createUI(root, getState, onChange, hooks = {}) {
  let open = false;
  let panel = 'char';
  let tab = 'equip';
  let shopTab = 'wares';
  let sel = null;
  let greet = '';
  let shopCache = { key: '', items: [] };
  const tip = (it) => `<b style="color:${RARITY[it.r].css}">${esc(it.name)}</b><br><small>${RARITY[it.r].name} · Stufe ${it.ilvl}${it.up ? ' · +' + it.up : ''}</small><br>${describe(it).map(esc).join('<br>')}`;
  const PRI = /^(smithup|buy|potion|cbuy|rank|donate|meal|go|eq|claim|slime|wear)\b/;
  const btn = (a, label, on = true) => `<button data-a="${a}"${PRI.test(a) ? ' class="pri"' : ''} ${on ? '' : 'disabled'}>${label}</button>`;

  function shopItems(s) {
    const hour = hooks.hour();
    const vl = town.vLevel(s.char);
    const key = `${hour}:${s.char.level}:${vl}`;
    if (shopCache.key !== key) shopCache = { key, items: town.genShop(hour, s.char.level, vl) };
    return shopCache.items;
  }

  function charBody(s) {
    const c = s.char;
    const st = s.stats;
    let body = '';
    if (tab === 'equip') {
      body += '<div class="cols"><div class="col"><h3>Angelegt</h3>';
      for (const k of SLOT_KEYS) {
        const it = c.equip[k];
        body += `<div class="slot" data-a="un|${k}">${it ? tip(it) + (k !== 'weapon' ? '<br><small class="act">Klick: ablegen</small>' : '') : `<span class="empty">${SLOTS[k]} – leer</span>`}</div>`;
      }
      body += `</div><div class="col"><h3>Inventar ${c.inv.length}/${MAX_INV}</h3><div class="inv">`;
      for (const it of c.inv) body += `<div class="item${sel === it.id ? ' sel' : ''}" data-a="it|${it.id}" style="border-color:${RARITY[it.r].css}" title="${esc(it.name)}">${esc(it.name.slice(0, 2))}</div>`;
      body += '</div>';
      const cur = c.inv.find((x) => x.id === sel);
      body += cur ? `<div class="detail">${tip(cur)}<br>${btn('eq|' + cur.id, 'Anlegen')}${s.mode === 'village' ? btn('sell|' + cur.id, `Verkaufen (${Math.max(1, Math.floor(itemValue(cur) * 0.4))} G)`) : ''}</div>` : '<div class="detail empty">Gegenstand wählen</div>';
      body += '</div></div>';
    } else if (tab === 'attr') {
      body += `<p>Freie Punkte: <b>${c.points}</b></p>`;
      for (const k of Object.keys(ATTR)) body += `<div class="attr"><span>${ATTR[k]} <b>${c.attrs[k]}</b><small>${ATTR_INFO[k]}</small></span>${btn('pt|' + k, '+', c.points > 0)}</div>`;
      body += `<h3>Werte</h3><p>Leben ${st.maxHp} · Nahkampf ${st.meleeDmg.toFixed(1)} · Magie ${st.magDmg.toFixed(1)} · Krit ${st.critChance.toFixed(1)} % · Rüstung ${st.armor.toFixed(0)} · Tempo ×${st.speedMult.toFixed(2)}</p>`;
    } else {
      const owned = ownedAbilities(c);
      body += '<p>Wähle bis zu drei Fähigkeiten (Q / R / F). Ultimative Fähigkeit auf C.</p>';
      for (let i = 0; i < 3; i++) {
        body += `<div class="abrow"><b>${['Q', 'R', 'F'][i]}</b> <select data-slot="${i}"><option value="">– leer –</option>${owned.map((id) => `<option value="${id}"${c.abil.equipped[i] === id ? ' selected' : ''}>${ABIL[id].name} (Rang ${rankOf(c, id)})</option>`).join('')}</select></div>`;
      }
      const ult = ultOf(c);
      body += `<div class="abrow"><b>C</b> ${ult ? ABIL[ult].name : 'Ultimative Fähigkeit ab Stufe ' + ABIL.inferno.lvl}</div><h3>Verfügbar</h3>`;
      for (const id of Object.keys(ABIL)) body += `<div class="abinfo${owned.includes(id) || id === ult ? '' : ' locked'}"><b>${ABIL[id].name}</b> <small>Stufe ${ABIL[id].lvl}</small><br><small>${ABIL[id].desc}</small></div>`;
    }
    const tabs = [['equip', 'Ausrüstung'], ['attr', 'Attribute' + (c.points ? ` (${c.points})` : '')], ['abil', 'Fähigkeiten']];
    return `<div class="tabs">${tabs.map(([k, n]) => `<button data-a="tab|${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${body}`;
  }

  function townBody(s) {
    const c = s.char;
    const vl = town.vLevel(c);
    let b = greet ? `<p class="talk">${esc(greet)}</p>` : '';
    if (panel === 'smith') {
      b += `<p>Verbessern erhöht alle Werte eines Gegenstands um 8 % je Stufe. Maximal +${town.maxUp(c)} (wächst mit dem Dorf).</p>`;
      b += '<div class="grid">';
      for (const k of SLOT_KEYS) {
        const it = c.equip[k];
        if (!it) continue;
        const max = it.up >= town.maxUp(c);
        const cost = town.upgradeCost(it);
        b += `<div class="slot">${tip(it)}<br>${max ? '<small>Maximal verbessert</small>' : btn('smithup|' + k, `Verbessern (${cost} G)`, c.gold >= cost)}</div>`;
      }
      b += '</div>';
      if (!SLOT_KEYS.some((k) => c.equip[k])) b += '<p class="empty">Du trägst nichts, das verbessert werden kann.</p>';
    } else if (panel === 'shop') {
      b += `<div class="tabs">${[['wares', 'Waren'], ['cosm', 'Kosmetik'], ['sell', 'Verkaufen']].map(([k, n]) => `<button data-a="stab|${k}" class="${shopTab === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      if (shopTab === 'wares') {
        const pp = town.potionPrice(c);
        b += `<div class="abrow"><span>Heiltrank (${c.potions}/99) <small>heilt 40 % Leben</small></span>${btn('potion', `Kaufen (${pp} G)`, c.gold >= pp && c.potions < 99)}</div><h3>Heute im Angebot</h3><div class="grid">`;
        const hour = hooks.hour();
        shopItems(s).forEach((it, i) => {
          const sold = c.shop.hour === hour && c.shop.bought.includes(i);
          b += `<div class="slot">${tip(it)}<br>${sold ? '<small>Verkauft</small>' : btn('buy|' + i, `Kaufen (${it.price} G)`, c.gold >= it.price && c.inv.length < MAX_INV)}</div>`;
        });
        b += '</div>';
      } else if (shopTab === 'cosm') {
        for (const [id, d] of Object.entries(town.COSMETICS)) {
          const own = c.cosmetics.owned.includes(id);
          const worn = c.shape === id || c.hat === id;
          b += `<div class="abrow"><span>${d.name} <small>${d.kind === 'shape' ? 'Form' : 'Hut'}</small></span>${own ? btn('wear|' + id, worn ? 'Ablegen' : 'Anziehen') : btn('cbuy|' + id, `Kaufen (${d.price} G)`, c.gold >= d.price)}</div>`;
        }
        b += `<div class="abrow"><span>Standardform / ohne Hut</span>${btn('wear|cube', 'Würfel')}${btn('wear|none', 'Kein Hut')}</div>`;
      } else {
        if (!c.inv.length) b += '<p class="empty">Dein Inventar ist leer.</p>';
        b += '<div class="grid">';
        for (const it of c.inv) b += `<div class="slot">${tip(it)}<br>${btn('sell|' + it.id, `Verkaufen (${Math.max(1, Math.floor(itemValue(it) * 0.4))} G)`)}</div>`;
        b += '</div>';
      }
    } else if (panel === 'mage') {
      b += '<p>Rang erhöht den Schaden bzw. die Heilung einer Fähigkeit um 25 % je Rang (max. 5). Ausrüsten im Held-Menü (I).</p>';
      b += '<h3>Schleimfarbe</h3><p>Jede Schleimart hat eigene Fähigkeiten und eigenen Fortschritt (Stufe, Punkte, Fähigkeiten). Beim Wechsel wird der Stand der bisherigen Art gespeichert; neue Arten starten bei Stufe 1. Gold, Ausrüstung und Dorf bleiben gemeinsam.</p>';
      for (const [id, sl] of Object.entries(SLIMES)) {
        const cur = c.slime === id;
        b += `<div class="abrow"><span><b style="color:#${sl.body.toString(16).padStart(6, '0')}">■</b> ${sl.name} <small>${sl.role}</small></span>${cur ? '<small class="act">Aktiv · Stufe ' + c.level + '</small>' : '<small>' + (c.classes && c.classes[id] ? 'Stufe ' + c.classes[id].level : 'neu') + '</small> ' + btn('slime|' + id, 'Wechseln')}</div>`;
      }
      b += '<h3>Fähigkeiten</h3>';
      const ult = ultOf(c);
      for (const id of [...ownedAbilities(c), ...(ult ? [ult] : [])]) {
        const r = rankOf(c, id);
        const cost = town.rankCost(c, id);
        b += `<div class="abinfo"><b>${ABIL[id].name}</b> <small>Rang ${r}/5</small><br><small>${ABIL[id].desc}</small><br>${r >= 5 ? '<small>Maximaler Rang</small>' : btn('rank|' + id, `Rang ${r + 1} (${cost} G)`, c.gold >= cost)}</div>`;
      }
    } else if (panel === 'guild') {
      const nxt = town.VILLAGE_LEVELS[vl + 1];
      b += `<h3>Tagesaufträge</h3>`;
      c.quests.list.forEach((q, i) => {
        b += `<div class="abrow"><span>${town.QUEST_TEXT[q.t](q.need)} <small>${q.have}/${q.need} · ${q.gold} G, ${q.xp} EP${q.potions ? ', ' + q.potions + ' Trank' : ''}</small></span>${q.claimed ? '<small>Erledigt</small>' : btn('claim|' + i, 'Abholen', q.have >= q.need)}</div>`;
      });
      b += `<h3>Dorfentwicklung: ${town.VILLAGE_NAMES[vl]} (Stufe ${vl})</h3><p>Kasse: <b>${c.village.fund}</b> Gold${nxt ? ` · nächste Stufe bei ${nxt}` : ' · Höchststufe'}. Höhere Stufen: größeres Sortiment, mehr Schmiede-Stufen, günstigere Tränke.</p>`;
      for (const n of [50, 200, 1000]) b += btn('donate|' + n, `${n} G spenden`, c.gold >= n);
    } else if (panel === 'tavern') {
      b += `<div class="abrow"><span>Mahlzeit <small>+15 % Erfahrung und Gold im nächsten Dungeon</small></span>${c.meal ? '<small>Gesättigt</small>' : btn('meal', `Essen (${town.MEAL_PRICE} G)`, c.gold >= town.MEAL_PRICE)}</div>`;
      b += `<h3>Deine Reise</h3><p>Besiegte Gegner: ${c.stats.kills} · gesäuberte Dungeons: ${c.stats.dungeons} · besiegte Endbosse: ${c.stats.bosses}</p>`;
    } else if (panel === 'portal') {
      const hr = THEMES[((hooks.hour() % THEMES.length) + THEMES.length) % THEMES.length].id;
      b += `<p>Wähle ein Gebiet. Das Stundengebiet gibt +25 % Erfahrung und Gold.</p><p><small>Boss-Jagd: nur Mini-Boss und Endboss, +50 % Erfahrung und Gold. Endlos: Etage um Etage, jede stärker (+15 % Belohnung je Etage), bis du fällst. Bestes Ergebnis: Etage ${c.stats.bestFloor || 0}.</small></p><div class="abrow"><span>Gruppencode <small>Leer = Dungeon mit deiner Lobby (bis zu 5). Mit Code: gleichen Code und gleiches Gebiet wählen.</small></span><input id="party" maxlength="24" value="${esc(hooks.party ? hooks.party() : '')}" placeholder="z. B. freunde42"></div>`;
      const gg = hooks.groupGo && hooks.groupGo();
      if (gg && town.areaOpen(c, gg.theme)) b += `<div class="abrow"><span><b>${esc(gg.name)}</b> ist im Dungeon: ${esc(town.themeById(gg.theme)?.name || '')}${gg.variant === 'bossjagd' ? ' (Boss-Jagd)' : gg.variant === 'endlos' ? ' (Endlos)' : ''}</span><span>${btn('go|' + gg.theme + '|' + gg.variant, 'Gruppe beitreten')}</span></div>`;
      for (const t of THEMES) {
        const ok = town.areaOpen(c, t.id);
        b += `<div class="abrow"><span>${t.name}${t.id === hr ? ' <small class="act">Stundengebiet +25 %</small>' : ''}<small>${ok ? '' : ' ab Stufe ' + town.AREA_LVL[t.id]}</small></span><span>${btn('go|' + t.id, 'Betreten', ok)} ${btn('go|' + t.id + '|bossjagd', 'Boss-Jagd', ok)} ${btn('go|' + t.id + '|endlos', 'Endlos', ok)}</span></div>`;
      }
    }
    return b;
  }

  // Kopfzeile fest, Inhalt scrollt; beim Neuzeichnen (z. B. nach einem Kauf) bleibt die Scrollposition erhalten
  let lastKey = '';
  function render() {
    const s = getState();
    const c = s.char;
    const key = `${panel}|${tab}|${shopTab}`;
    const old = root.querySelector('.pbody');
    const keepTop = old && key === lastKey ? old.scrollTop : 0;
    const body = panel === 'char' ? charBody(s) : townBody(s);
    const xpPct = c.level < MAX_LEVEL ? Math.min(100, Math.round((c.xp / xpNeed(c.level)) * 100)) : 100;
    root.innerHTML = `<div class="panel box"><div class="head"><div class="ttl"><b>${PANEL_TITLE[panel]}</b><small>${esc(c.name)} · Stufe ${c.level}${c.level < MAX_LEVEL ? ` (${c.xp}/${xpNeed(c.level)} EP)` : ' (Max)'} · ${sizeName(c.level)}</small></div><div class="chips"><span class="chip gold">Gold ${c.gold}</span><span class="chip">Tränke ${c.potions}</span></div><button class="x" data-a="close" aria-label="Schließen">×</button></div><div class="xpl"><i style="width:${xpPct}%"></i></div><div class="pbody">${body}</div></div>`;
    const nb = root.querySelector('.pbody');
    if (nb) nb.scrollTop = keepTop;
    lastKey = key;
  }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-a]');
    if (!t || t.disabled) return;
    const s = getState();
    const c = s.char;
    const [a, arg, arg2] = t.dataset.a.split('|');
    const done = () => { refreshStats(s); onChange(); };
    switch (a) {
      case 'close': return toggle(false);
      case 'tab': tab = arg; break;
      case 'stab': shopTab = arg; break;
      case 'it': sel = arg; break;
      case 'eq': equipItem(c, arg); sel = null; done(); break;
      case 'sell': if (s.mode === 'village') { sellItem(c, arg); sel = null; onChange(); } break;
      case 'un': unequipItem(c, arg); done(); break;
      case 'pt': { const mh = s.stats.maxHp; spendPoint(c, arg); refreshStats(s); s.player.hp += s.stats.maxHp - mh; onChange(); break; }
      case 'smithup': if (town.upgradeItem(c, arg)) done(); break;
      case 'potion': if (town.buyPotion(c)) onChange(); break;
      case 'buy': if (town.buyItem(c, shopItems(s), hooks.hour(), +arg)) onChange(); break;
      case 'cbuy': if (town.buyCosmetic(c, arg)) onChange(); break;
      case 'wear': {
        if (arg === 'none') town.wearCosmetic(c, null);
        else if (arg === 'cube') town.wearCosmetic(c, 'cube');
        else if (c.shape === arg) town.wearCosmetic(c, 'cube');
        else if (c.hat === arg) town.wearCosmetic(c, null);
        else town.wearCosmetic(c, arg);
        onChange();
        break;
      }
      case 'rank': if (town.rankUp(c, arg)) onChange(); break;
      case 'claim': { const r = town.claimQuest(c, +arg); if (r) { if (r.levels) { refreshStats(s); s.player.hp = s.player.maxHp; hooks.toast?.(`Stufe ${c.level}!`); } onChange(); } break; }
      case 'donate': { const r = town.donate(c, +arg); if (r === 'levelup') hooks.toast?.(`Das Dorf wächst: ${town.VILLAGE_NAMES[town.vLevel(c)]}!`); if (r) onChange(); break; }
      case 'meal': if (town.buyMeal(c)) onChange(); break;
      case 'slime': if (setSlime(c, arg)) { refreshStats(s); done(); } break;
      case 'go': if (town.areaOpen(c, arg)) { const code = root.querySelector('#party')?.value || ''; toggle(false); hooks.travel?.(arg, code, arg2 || 'normal'); return; } break;
      default: break;
    }
    render();
  });
  root.addEventListener('change', (e) => {
    const sl = e.target.dataset.slot;
    if (sl === undefined) return;
    setAbility(getState().char, +sl, e.target.value || null);
    onChange();
    render();
  });

  function show(p, text = '') {
    panel = p;
    greet = text;
    open = true;
    root.style.display = 'flex';
    document.body.classList.add('ui');
    lastKey = '';
    render();
  }
  function toggle(v = !open) {
    if (!v) { open = false; root.style.display = 'none'; document.body.classList.remove('ui'); return; }
    show('char');
  }
  window.__uiOpen = () => open;
  return {
    toggle,
    isOpen: () => open,
    refresh: () => open && render(),
    openNpc: (id, text) => { if (NPC_PANEL[id]) { show(NPC_PANEL[id], text); return true; } return false; },
    openPortal: () => show('portal'),
  };
}
