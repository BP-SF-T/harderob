import { CATS, SEASONS, uid, iso, parse, byId, plural, monthGrid, shiftMonth, filterItems, removeOutfit, packList, emptyState, parseBackup, needCopy } from './logic.js';
import { state, load, replaceAll, backup, hasBroken, onOtherTab, copied, changedAt, noteCopy } from './store.js';
import { cloud, startCloud, syncNow, turnOn, turnOff, join } from './cloud.js';
import { h, btn, row, icon, head, sheet, ask, field, select, chips, choose, pic, dot, flat, heart, commit, redraw, onDraw, focusKey, pickFiles, download, say, warn } from './ui.js';
import { addItems, editItem } from './photo.js';
import { fitView, openOutfit, copyOutfit } from './fit.js';

const app = document.getElementById('app'), nav = document.getElementById('nav');
const today = () => iso(new Date());
const fmt = (d, o) => parse(d).toLocaleDateString('uk-UA', o);
const dayName = d => fmt(d, { day: 'numeric', month: 'long' });
const go = tab => { location.hash = tab; };

async function saveCopy(raw = false) {
  try {
    download(await backup(raw === true), `harderob-${raw === true ? 'neprochytane-' : ''}${today()}.json`); say('Копію створено');
    if (raw !== true) { await noteCopy({ at: Date.now() }); redraw(); }
  } catch { warn('Не вдалося зібрати копію: браузер не віддав одне з фото. Онови сторінку і спробуй ще раз.'); }
}
function reminder() {
  if ((cloud.on && !cloud.error) || !needCopy({ items: state.items.length, changed: changedAt(), ...copied, now: Date.now() })) return null;
  return h('section', { className: 'card remind' }, h('p', {}, copied.at ? `Останню копію збережено ${new Date(copied.at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}, відтоді гардероб змінився.` : 'Копії гардероба ще немає. Збережи копію, щоб не втратити його.'),
    row(btn('Зберегти копію', saveCopy, 'p small'), btn('Пізніше', async () => { await noteCopy({ later: Date.now() }); redraw(); }, 'quiet small')));
}

// ---- Гардероб
const filter = { cat: '', season: '', fav: false, q: '' };
function itemsView() {
  const add = props => pickFiles(files => addItems(files), props);
  const adders = () => [btn('+ Додати фото', () => add({ multiple: true }), 'p', { 'data-k': 'add' }), btn('Зняти камерою', () => add({ capture: 'environment' }), 'touch')];
  if (!state.items.length) return [
    head('Поки порожньо', 'Гардероб', 'Тут будуть фото твоїх речей.'),
    h('section', { className: 'card first' }, h('h2', {}, 'Почни з однієї речі'),
      h('ol', {}, h('li', {}, 'Розклади її на рівному тлі іншого кольору: темну на світлому, світлу на темному.'), h('li', {}, 'Сфотографуй зверху, щоб річ умістилася повністю.'), h('li', {}, 'Додай фото. Тло можна прибрати одразу.')),
      row(...adders())),
  ];
  const grid = h('div', { className: 'grid' }), found = h('p', { className: 'mute', role: 'status' });
  const fill = () => {
    const list = filterItems(state.items, filter);
    found.textContent = list.length === state.items.length ? '' : list.length ? 'Знайдено: ' + plural(list.length, 'річ', 'речі', 'речей') : 'Нічого не знайшлося. Зміни фільтр або пошук.';
    grid.replaceChildren(...list.map(x => h('article', { className: 'item' },
      h('button', { type: 'button', className: 'open', 'data-k': 'i' + x.id, 'aria-label': 'Змінити: ' + x.name, onclick: () => editItem(x) }, h('span', { className: 'photo' }, pic(x)), h('span', { className: 'name' }, x.name), h('span', { className: 'meta' }, dot(x.color), `${CATS[x.cat]}, ${SEASONS[x.season].toLowerCase()}`)),
      heart(x, 'f' + x.id))));
  };
  fill();
  return [
    head(plural(state.items.length, 'річ', 'речі', 'речей'), 'Гардероб', 'Натисни на річ, щоб змінити або видалити її.', ...adders()),
    h('div', { className: 'filters' }, chips({ '': 'Усе', ...CATS }, filter.cat, v => { filter.cat = v; redraw(); }, 'Категорія'),
      row(h('input', { type: 'search', placeholder: 'Пошук', 'aria-label': 'Пошук за назвою, кольором або приміткою', value: filter.q, 'data-k': 'q', oninput: e => { filter.q = e.target.value; fill(); } }),
        select({ '': 'Будь-який сезон', ...SEASONS }, filter.season, { 'aria-label': 'Сезон', 'data-k': 'season', onchange: e => { filter.season = e.target.value; fill(); } }),
        btn('Улюблені', () => { filter.fav = !filter.fav; redraw(); }, '', { 'aria-pressed': String(filter.fav), 'data-k': 'favs' }))),
    found, grid,
  ];
}

// ---- Образи
async function dropOutfit(o) {
  const days = Object.values(state.days).filter(x => x === o.id).length, trips = state.trips.filter(t => t.outfits.includes(o.id)).length;
  const used = [days && `у календарі (${plural(days, 'день', 'дні', 'днів')})`, trips && `у валізі (${plural(trips, 'поїздка', 'поїздки', 'поїздок')})`].filter(Boolean).join(' і ');
  if (!await ask(`Видалити «${o.name}»?`, (used ? `Цей образ є ${used}. Він зникне й звідти. ` : '') + 'Самі речі лишаться в гардеробі.', 'Видалити')) return;
  removeOutfit(state, o.id);
  if (await commit()) say('Образ видалено');
}
const toFit = async id => { if (await openOutfit(id)) go('fit'); };
let favOutfits = false;
function outfitsView() {
  if (!state.outfits.length) return [head('Поки порожньо', 'Образи', 'Тут будуть збережені поєднання речей.'), h('section', { className: 'card first' }, h('p', {}, 'Склади перший образ у примірочній: одягни модель і натисни «Зберегти образ».'), row(btn('Відкрити примірочну', () => go('fit'), 'p')))];
  const list = state.outfits.filter(o => !favOutfits || o.fav);
  return [
    head(plural(state.outfits.length, 'образ', 'образи', 'образів'), 'Образи', 'Збережені поєднання речей.', btn('+ Новий образ', () => toFit(null), 'p')),
    h('div', { className: 'filters' }, row(btn('Улюблені', () => { favOutfits = !favOutfits; redraw(); }, '', { 'aria-pressed': String(favOutfits), 'data-k': 'favs' }))),
    !list.length && h('p', { className: 'mute' }, 'Улюблених образів ще немає. Познач образ сердечком.'),
    h('div', { className: 'grid big' }, list.map(o => h('article', { className: 'item' },
      h('button', { type: 'button', className: 'open', 'aria-label': 'Відкрити в примірочній: ' + o.name, 'data-k': 'o' + o.id, onclick: () => toFit(o.id) }, flat(o.pieces), h('span', { className: 'name' }, o.name), h('span', { className: 'meta' }, plural(o.pieces.length, 'річ', 'речі', 'речей'))),
      heart(o, 'f' + o.id), h('div', { className: 'acts' }, btn('Копіювати', async () => { if (await copyOutfit(o.id)) go('fit'); }, 'quiet small', { 'aria-label': 'Копіювати: ' + o.name }), btn('Видалити', () => dropOutfit(o), 'quiet small', { 'aria-label': 'Видалити: ' + o.name }))))),
  ];
}

// ---- Календар
let month = today().slice(0, 7);
const outfitEntries = () => state.outfits.map(o => ({ id: o.id, name: o.name, kid: flat(o.pieces) }));
async function pickDay(d) {
  if (!state.outfits.length) { if (await ask('Ще немає образів', 'Спершу збережи образ у примірочній, тоді його можна поставити на день.', 'До примірочної')) go('fit'); return; }
  const got = await choose(`Образ на ${dayName(d)}`, [{ id: '', name: 'Без образу', kid: null }, ...outfitEntries()], [state.days[d] ?? ''], { many: false });
  if (!got) return;
  if (got[0]) state.days[d] = got[0]; else delete state.days[d];
  commit();
}
function calendarView() {
  const now = today(), y = +month.slice(0, 4), m = +month.slice(5) - 1, turn = n => { month = shiftMonth(month, n); redraw(); };
  const name = fmt(month + '-01', { month: 'long' }), planned = byId(state.outfits, state.days[now]);
  return [
    head(`Сьогодні ${dayName(now)}`, 'Календар', planned ? `На сьогодні: ${planned.name}` : 'Натисни на день, щоб поставити образ.'),
    h('section', { className: 'card' },
      h('div', { className: 'sec' }, h('h2', { 'aria-live': 'polite' }, `${name[0].toUpperCase()}${name.slice(1)} ${y}`), row(btn('‹', () => turn(-1), 'small', { 'aria-label': 'Попередній місяць', 'data-k': 'prev' }), btn('Сьогодні', () => { month = today().slice(0, 7); redraw(); }, 'small', { 'data-k': 'now' }), btn('›', () => turn(1), 'small', { 'aria-label': 'Наступний місяць', 'data-k': 'next' }))),
      h('div', { className: 'month' }, ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map(x => h('span', { className: 'wd', 'aria-hidden': 'true' }, x)),
        monthGrid(y, m).map(d => {
          const o = byId(state.outfits, state.days[d]);
          return h('button', { type: 'button', className: 'day' + (d === now ? ' today' : '') + (d.startsWith(month) ? '' : ' out'), 'data-k': d, 'aria-current': d === now ? 'date' : null, 'aria-label': `${dayName(d)}, ${o ? 'образ: ' + o.name : 'без образу'}`, onclick: () => pickDay(d) }, h('span', { className: 'num' }, +d.slice(8)), o && flat(o.pieces), o && h('span', { className: 'name' }, o.name));
        }))),
  ];
}

// ---- Валіза
async function editTrip(t) {
  const input = props => h('input', { required: true, ...props });
  const name = input({ value: t?.name ?? '', maxLength: 80, autocomplete: 'off', onchange: () => { name.value = name.value.trim(); } });
  const from = input({ type: 'date', min: '2000-01-01', max: '2099-12-31', value: t?.from ?? today() }), to = input({ type: 'date', min: '2000-01-01', max: '2099-12-31', value: t?.to ?? today() });
  const check = () => to.setCustomValidity(to.value && to.value < from.value ? 'Кінець не може бути раніше за початок.' : '');
  from.oninput = to.oninput = check;
  const r = await sheet(t ? 'Змінити поїздку' : 'Нова поїздка', [field('Куди', name), row(field('Від', from), field('До', to))], { extra: t ? [['Видалити', 'del']] : [], onSave: () => {
    const v = { name: name.value.trim(), from: from.value, to: to.value };
    if (t) Object.assign(t, v); else state.trips.push({ id: uid(), ...v, outfits: [], items: [], packed: [] });
    commit();
  } });
  if (r === 'del' && await ask(`Видалити «${t.name}»?`, 'Зникне поїздка і її список. Речі й образи лишаться.', 'Видалити')) { state.trips = state.trips.filter(x => x !== t); commit(); }
}
function tripCard(t) {
  const list = packList(state, t), done = list.filter(x => t.packed.includes(x.id)).length;
  const add = (key, title, entries) => async () => { const got = await choose(title, entries, t[key]); if (got) { t[key] = got; commit(); } };
  const outfits = t.outfits.map(id => byId(state.outfits, id).name);
  return h('section', { className: 'card' },
    h('div', { className: 'sec' }, h('div', {}, h('h2', {}, t.name), h('p', { className: 'mute' }, t.from === t.to ? dayName(t.from) : `${dayName(t.from)} – ${dayName(t.to)}`)), btn('Змінити', () => editTrip(t), 'small', { 'aria-label': 'Змінити: ' + t.name, 'data-k': 'e' + t.id })),
    outfits.length > 0 && h('p', {}, 'Образи: ' + outfits.join(', ')),
    row(state.outfits.length > 0 && btn('Вибрати образи', add('outfits', 'Образи у валізу', outfitEntries()), '', { 'data-k': 'o' + t.id }), state.items.length > 0 && btn('Вибрати окремі речі', add('items', 'Окремі речі у валізу', state.items.map(x => ({ id: x.id, name: x.name, kid: pic(x) }))), '', { 'data-k': 'i' + t.id })),
    !state.items.length && h('p', { className: 'mute' }, 'Спершу додай речі в гардероб, тоді їх можна буде покласти сюди.'),
    list.length > 0 && [h('p', { className: 'count' }, done === list.length ? 'Усе спаковано' : `Спаковано ${done} з ${list.length}`),
      h('ul', { className: 'list' }, list.map(x => h('li', {}, h('label', { className: 'tick' }, h('input', { type: 'checkbox', checked: t.packed.includes(x.id), 'data-k': t.id + x.id, onchange: e => { t.packed = e.target.checked ? [...t.packed, x.id] : t.packed.filter(id => id !== x.id); commit(); } }), h('span', { className: 'thumb' }, pic(x)), h('span', { className: 'name' }, x.name)))))]);
}
function tripsView() {
  const now = today(), by = (a, b) => a.from.localeCompare(b.from), past = state.trips.filter(t => t.to < now).sort(by).reverse(), next = state.trips.filter(t => t.to >= now).sort(by);
  return [
    head(state.trips.length ? plural(state.trips.length, 'поїздка', 'поїздки', 'поїздок') : 'Поки порожньо', 'Валіза', 'Список речей у дорогу з образів і окремих речей, без повторів.', btn('+ Нова поїздка', () => editTrip(), 'p', { 'data-k': 'new' })),
    h('div', { className: 'trips' }, next.map(tripCard)),
    past.length > 0 && h('details', { className: 'past' }, h('summary', {}, `Минулі (${past.length})`), h('div', { className: 'trips' }, past.map(tripCard))),
  ];
}

// ---- Дані
const clock = t => new Date(t).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
function syncSection() {
  const said = h('p', { role: 'status' }, cloud.error ? `Синхронізація зупинилась: ${cloud.error}.` : !cloud.on ? '' : cloud.left ? `Передаю фото, лишилося ${cloud.left}.` : cloud.busy ? 'Оновлюю…' : cloud.at ? `Працює. Останній раз о ${clock(cloud.at)}.` : 'Зʼєднуюсь…');
  if (cloud.on) return [h('p', {}, 'Гардероб на твоїх пристроях однаковий. Незбережений образ у примірочній у кожного свій.'), said, row(btn('Оновити зараз', () => syncNow(), '', { 'data-k': 'sync' }), btn('Вимкнути тут', () => { turnOff(); redraw(); }, 'quiet'))];
  const what = 'Речі, образи й усі фото, разом із твоїм, шифруються на пристрої й лягають у твоє приватне сховище на GitHub.';
  if (cloud.ready) return [h('p', {}, '«Форма» або «План 2027» тут уже підключені, тож код і пароль не потрібні. ' + what), row(btn('Увімкнути синхронізацію', async () => { const p = turnOn(); redraw(); await p; }, 'p', { 'data-k': 'sync' }))];
  const code = h('input', { autocomplete: 'off', autocapitalize: 'none', spellcheck: false, required: true }), pass = h('input', { type: 'password', autocomplete: 'off', required: true }), ok = h('button', { className: 'p' }, 'Підключити');
  return [h('p', {}, what), h('p', { className: 'mute' }, 'Код бери у «Формі» на підключеному пристрої: «Дані» → «Камера не працює» → «Скопіювати код».'),
    h('form', { onsubmit: async e => {
      e.preventDefault(); ok.disabled = true; said.textContent = 'Підключаю, це кілька секунд…';
      try { await join(code.value, pass.value.trim()); redraw(); } catch (x) { said.textContent = `Не вийшло: ${x.message}.`; }
      ok.disabled = false;
    } }, field('Код', code), field('Пароль від синхронізації «Форми»', pass), row(ok)), said];
}
function dataView() {
  const everywhere = cloud.on ? ' Синхронізація ввімкнена, тому це станеться на всіх твоїх пристроях.' : '';
  const lost = hasBroken() ? ' Непрочитані старі дані теж зникнуть, тому спершу завантаж їх.' : '';
  const attempt = async (fn, ok) => {
    try { await fn(); warn(''); redraw(); say(ok); }
    catch (e) { warn(e?.name === 'QuotaExceededError' ? 'Не вдалося: у браузері мало місця. Твої дані не змінено.' : 'Не вдалося, твої дані не змінено. ' + (e?.message ?? '')); }
  };
  const restore = () => pickFiles(async ([f]) => {
    let next, blobs = {};
    try {
      next = parseBackup(await f.text());
      for (const [id, url] of Object.entries(next.photos)) { blobs[id] = await (await fetch(url)).blob(); (await createImageBitmap(blobs[id])).close(); }
    } catch (e) { warn(`Файл «${f.name}» не підійшов. ${/[а-яі]/i.test(e.message) ? e.message : 'Одне з фото пошкоджене.'} Твої дані не змінено.`); return; }
    const s = next.state;
    if (await ask('Замінити гардероб копією?', `У файлі: ${plural(s.items.length, 'річ', 'речі', 'речей')}, ${plural(s.outfits.length, 'образ', 'образи', 'образів')}, ${plural(s.trips.length, 'поїздка', 'поїздки', 'поїздок')}.${next.missing ? ` Без фото: ${next.missing}.` : ''} Усе, що є на сайті зараз, буде замінено.${everywhere || (cloud.ready ? ' Якщо потім увімкнути синхронізацію, заміна станеться й на інших пристроях.' : '')}${lost}`, 'Замінити')) await attempt(() => replaceAll(s, blobs, { copy: Date.now() }), 'Відновлено з копії');
  }, { accept: '.json,application/json' });
  return [
    cloud.on ? head('Синхронізовано', 'Дані', 'Гардероб є в цьому браузері й, зашифрований, у твоєму приватному сховищі.') : head('Лише в цьому браузері', 'Дані', 'Гардероб нікуди не надсилається. Якщо очистити дані браузера, він зникне, тому час від часу зберігай копію.'),
    h('div', { className: 'trips' },
      h('section', { className: 'card' }, h('h2', {}, 'Телефон і компʼютер'), syncSection()),
      h('section', { className: 'card' }, h('h2', {}, 'Резервна копія'), h('p', {}, 'Один файл з усіма речами, образами, поїздками й фото. Його можна відкрити на іншому пристрої. Файл не зашифрований.'), row(btn('Завантажити копію', saveCopy, 'p', { 'data-k': 'backup' }), hasBroken() && btn('Завантажити непрочитані дані', () => saveCopy(true)))),
      h('section', { className: 'card' }, h('h2', {}, 'Відновити з копії'), h('p', {}, 'Сайт спершу перевірить файл і перепитає, перш ніж щось замінити.'), row(btn('Вибрати файл', restore, '', { 'data-k': 'restore' }))),
      h('section', { className: 'card' }, h('h2', {}, 'Очистити все'), h('p', {}, 'Прибере всі речі, образи, календар, поїздки й фото з цього браузера.'), row(btn('Очистити все', async () => {
        if (await ask('Очистити весь гардероб?', 'Повернути дані можна буде лише з копії, яку ти зберіг раніше.' + everywhere + lost, 'Очистити все')) await attempt(() => replaceAll(emptyState(), {}, { forget: !cloud.on }), 'Гардероб очищено');
      }, 'danger', { 'data-k': 'clear' }))),
    ),
  ];
}

const VIEWS = { items: ['Гардероб', itemsView], fit: ['Примірочна', fitView], outfits: ['Образи', outfitsView], calendar: ['Календар', calendarView], trips: ['Валіза', tripsView], data: ['Дані', dataView] };
const tab = () => (Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : 'items');
function render() {
  const now = tab(), k = document.activeElement?.closest('#app') && document.activeElement.dataset.k;
  const at = Object.fromEntries([...app.querySelectorAll('[data-scroll]')].map(e => [e.dataset.scroll, [e.scrollLeft, e.scrollTop]]));
  const shut = [...app.querySelectorAll('details')].map(d => d.open), same = app.dataset.tab === now;
  document.title = `${VIEWS[now][0]} · Мій гардероб`;
  nav.replaceChildren(...Object.entries(VIEWS).map(([id, [name]]) => h('a', { href: '#' + id, 'aria-current': id === now ? 'page' : null }, icon(id), h('span', {}, name))));
  app.replaceChildren(...[now === 'items' && reminder(), ...VIEWS[now][1]()].filter(Boolean));
  app.dataset.tab = now;
  for (const e of app.querySelectorAll('[data-scroll]')) if (at[e.dataset.scroll]) [e.scrollLeft, e.scrollTop] = at[e.dataset.scroll];
  if (same) app.querySelectorAll('details').forEach((d, i) => { if (i in shut) d.open = shut[i]; });
  if (same && k) focusKey(k);
}
onDraw(render);
addEventListener('hashchange', () => { render(); scrollTo(0, 0); app.querySelector('h1').focus({ preventScroll: true }); });
onOtherTab(() => { if (document.querySelector('dialog')) warn('Гардероб змінено в іншій вкладці. Онови сторінку, інакше нове тут не збережеться.'); else location.reload(); });

const problem = await load();
render(); warn(problem);
startCloud({ uiBusy: () => !!document.querySelector('dialog, .dragging, input[type=search]:focus'), changed: got => { if (got || (tab() === 'data' && !document.querySelector('dialog') && !(!cloud.on && document.activeElement?.closest('form')))) render(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // без нього сайт працює, лише не офлайн
