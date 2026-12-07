// Charakter-Menü (Ausrüstung, Inventar, Attribute, Fähigkeiten). DOM-Schicht, keine Spiellogik.
import { RARITY, SLOTS, SLOT_KEYS, ABIL, MAX_INV } from './game/data.js';
import { describe } from './game/items.js';
import { xpNeed, sizeName, ownedAbilities, rankOf, ultOf, spendPoint, equipItem, unequipItem, sellItem, setAbility, MAX_LEVEL } from './game/char.js';
import { refreshStats } from './game/sim.js';

const ATTR = { str: 'Stärke', vit: 'Vitalität', agi: 'Gewandtheit', mag: 'Magie' };
const ATTR_INFO = { str: '+5 % Nahkampfschaden', vit: '+5 Leben', agi: '+0,5 % Krit, schneller, kürzere Rollpause', mag: '+5 % Fähigkeitsschaden' };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function createUI(root, getState, onChange) {
  let open = false;
  let tab = 'equip';
  let sel = null;
  const tip = (it) => `<b style="color:${RARITY[it.r].css}">${esc(it.name)}</b><br><small>${RARITY[it.r].name} · Stufe ${it.ilvl}${it.up ? ' · +' + it.up : ''}</small><br>${describe(it).map(esc).join('<br>')}`;

  function render() {
    const s = getState();
    const c = s.char;
    const st = s.stats;
    const tabs = [['equip', 'Ausrüstung'], ['attr', 'Attribute' + (c.points ? ` (${c.points})` : '')], ['abil', 'Fähigkeiten']];
    let body = '';
    if (tab === 'equip') {
      body += '<div class="cols"><div class="col"><h3>Angelegt</h3>';
      for (const k of SLOT_KEYS) {
        const it = c.equip[k];
        body += `<div class="slot" data-un="${k}">${it ? tip(it) + (k !== 'weapon' ? '<br><small class="act">Klick: ablegen</small>' : '') : `<span class="empty">${SLOTS[k]} – leer</span>`}</div>`;
      }
      body += `</div><div class="col"><h3>Inventar ${c.inv.length}/${MAX_INV}</h3><div class="inv">`;
      for (const it of c.inv) body += `<div class="item${sel === it.id ? ' sel' : ''}" data-it="${it.id}" style="border-color:${RARITY[it.r].css}" title="${esc(it.name)}">${esc(it.name.slice(0, 2))}</div>`;
      body += '</div>';
      const cur = c.inv.find((x) => x.id === sel);
      body += cur ? `<div class="detail">${tip(cur)}<br><button data-eq="${cur.id}">Anlegen</button>${s.mode === 'village' ? `<button data-sell="${cur.id}">Verkaufen</button>` : ''}</div>` : '<div class="detail empty">Gegenstand wählen</div>';
      body += '</div></div>';
    } else if (tab === 'attr') {
      body += `<p>Freie Punkte: <b>${c.points}</b></p>`;
      for (const k of Object.keys(ATTR)) body += `<div class="attr"><span>${ATTR[k]} <b>${c.attrs[k]}</b><small>${ATTR_INFO[k]}</small></span><button data-pt="${k}" ${c.points ? '' : 'disabled'}>+</button></div>`;
      body += `<h3>Werte</h3><p>Leben ${st.maxHp} · Nahkampf ${st.meleeDmg.toFixed(1)} · Magie ${st.magDmg.toFixed(1)} · Krit ${st.critChance.toFixed(1)} % · Rüstung ${st.armor.toFixed(0)} · Tempo ×${st.speedMult.toFixed(2)}</p>`;
    } else {
      const owned = ownedAbilities(c);
      body += '<p>Wähle bis zu drei Fähigkeiten (Q / R / F). Ultimative Fähigkeit auf C.</p>';
      for (let i = 0; i < 3; i++) {
        body += `<div class="abrow"><b>${['Q', 'R', 'F'][i]}</b> `;
        body += `<select data-slot="${i}"><option value="">– leer –</option>${owned.map((id) => `<option value="${id}"${c.abil.equipped[i] === id ? ' selected' : ''}>${ABIL[id].name} (Rang ${rankOf(c, id)})</option>`).join('')}</select></div>`;
      }
      const ult = ultOf(c);
      body += `<div class="abrow"><b>C</b> ${ult ? ABIL[ult].name : 'Ultimative Fähigkeit ab Stufe ' + ABIL.inferno.lvl}</div><h3>Verfügbar</h3>`;
      for (const id of Object.keys(ABIL)) body += `<div class="abinfo${owned.includes(id) || id === ult ? '' : ' locked'}"><b>${ABIL[id].name}</b> <small>Stufe ${ABIL[id].lvl}</small><br><small>${ABIL[id].desc}</small></div>`;
    }
    root.innerHTML = `<div class="panel box"><div class="head"><b>${esc(c.name)}</b> · Stufe ${c.level}${c.level < MAX_LEVEL ? ` (${c.xp}/${xpNeed(c.level)} EP)` : ' (Max)'} · ${sizeName(c.level)} · Gold ${c.gold} · Tränke ${c.potions}<button data-close>×</button></div><div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${body}</div>`;
  }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-it],[data-eq],[data-sell],[data-un],[data-pt],[data-close]');
    if (!t) return;
    const s = getState();
    const d = t.dataset;
    if (d.tab) tab = d.tab;
    else if (d.it) sel = d.it;
    else if (d.eq) { equipItem(s.char, d.eq); sel = null; refreshStats(s); onChange(); }
    else if (d.sell) { sellItem(s.char, d.sell); sel = null; onChange(); }
    else if (d.un) { unequipItem(s.char, d.un); refreshStats(s); onChange(); }
    else if (d.pt) { spendPoint(s.char, d.pt); const mh = s.stats.maxHp; refreshStats(s); s.player.hp += s.stats.maxHp - mh; onChange(); }
    else if (e.target.closest('[data-close]')) return toggle(false);
    render();
  });
  root.addEventListener('change', (e) => {
    const sl = e.target.dataset.slot;
    if (sl === undefined) return;
    setAbility(getState().char, +sl, e.target.value || null);
    onChange();
    render();
  });

  function toggle(v = !open) {
    open = v;
    root.style.display = open ? 'flex' : 'none';
    if (open) render();
  }
  window.__uiOpen = () => open;
  return { toggle, isOpen: () => open, refresh: () => open && render() };
}
