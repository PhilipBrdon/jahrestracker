'use strict';
{
const VERSION = 21; // immer zusammen mit CACHE in sw.js erhöhen
const SCHLUESSEL = 'jahrestracker';
const ARTEN = {
  film: { name: 'Film', viele: 'Filme', wann: 'Gesehen' },
  serie: { name: 'Serie', viele: 'Serien', wann: 'Gesehen' },
  spiel: { name: 'Spiel', viele: 'Spiele', wann: 'Gespielt' },
  buch: { name: 'Buch', viele: 'Bücher', wann: 'Gelesen' },
};
const ICONS = {
  film: '<path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10 2.3 6.6l17.6-3.7.7 3.4z"/><path d="m7.6 5.5 2.6 2.9M13 4.3l2.6 3"/>',
  serie: '<rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="m7.5 2.5 4.5 4.5 4.5-4.5"/><path d="M17.5 11v0M17.5 15v0"/>',
  spiel: '<path d="M7 6.5h10a5 5 0 0 1 4.9 4.1l.9 5a2.7 2.7 0 0 1-4.7 2.2L15.8 15H8.2l-2.3 2.8a2.7 2.7 0 0 1-4.7-2.2l.9-5A5 5 0 0 1 7 6.5z"/><path d="M8 9v4M6 11h4M15 12v0M17.5 10v0"/>',
  buch: '<path d="M12 6.5C10 4.8 6.8 4 2.5 4v14.5c4.3 0 7.5.8 9.5 2.5 2-1.7 5.2-2.5 9.5-2.5V4C17.2 4 14 4.8 12 6.5z"/><path d="M12 6.5V21"/>',
};
const PLAETZE = 10;
const SKALA = 5;
const STUFEN = Array.from({ length: SKALA * 2 - 1 }, (_, i) => 1 + i / 2); // 1, 1,5, 2 … 5
const notenText = n => String(n).replace('.', ',');
const gueltigeNote = n => STUFEN.includes(n) ? n : null;
// Bis Version 9 ging die Skala bis 10. Solche Daten haben kein Feld "skala".
const gueltig = (n, max) => Number.isInteger(n) && n >= 1 && n <= max ? n : null;
const umrechnen = n => gueltig(n, 10) && Math.ceil(n / 2);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const heute = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
const jetztJahr = () => new Date().getFullYear();
const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const anzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/* ---------- Bewegung ---------- */

const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
const SANFT = 'cubic-bezier(.2,.8,.2,1)', FEDER = 'cubic-bezier(.3,1.35,.5,1)';
const bewegen = (el, von, bis, dauer = 280, extra = {}) => ruhig.matches || !el.animate ? null
  : el.animate([von, bis], { duration: dauer, easing: SANFT, fill: 'backwards', ...extra });

// Zeichnet eine Liste neu und lässt die Zeilen von der alten an die neue Stelle gleiten.
function gleiten(liste, zeichneNeu, still) {
  const zeilen = () => [...liste.children].map(li => [li, li.dataset.id || li.firstElementChild?.dataset?.id || li.firstElementChild?.dataset?.dazu]).filter(z => z[1]);
  const vorher = new Map(still || ruhig.matches ? [] : zeilen().map(([li, id]) => [id, li.getBoundingClientRect().top]));
  // Schon geladene Bilder weiterverwenden, damit beim Neuzeichnen nichts flackert.
  const bilder = new Map([...liste.querySelectorAll('.cover img')].map(b => [b.src, b]));
  zeichneNeu();
  liste.querySelectorAll('.cover img').forEach(b => { const alt = bilder.get(b.src); if (alt) { bilder.delete(b.src); b.replaceWith(alt); } });
  if (still || ruhig.matches) return;
  // Erst alles messen, dann bewegen.
  const plan = zeilen().map(([li, id]) => [li, vorher.get(id), li.getBoundingClientRect().top]);
  let neu = 0;
  for (const [li, alt, top] of plan) {
    if (alt === undefined) {
      if (top < innerHeight) bewegen(li, { opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }, 300, { delay: Math.min(neu++, 10) * 25 });
    } else if (Math.abs(alt - top) > 1 && (top < innerHeight || alt < innerHeight)) {
      bewegen(li, { transform: `translateY(${alt - top}px)` }, { transform: 'none' }, 340);
    }
  }
}

// Mit "fuer" bekommt ein Feld sofort die Tastatur. Der Bogen gleitet dann nicht herein: iOS misst beim
// Fokussieren, wo das Feld gerade ist, und schöbe den Bogen sonst nach oben aus dem Bild.
function auf(d, fuer) {
  d.schliesst?.cancel();
  d.classList.remove('geht');
  d.showModal();
  d.scrollTop = 0;
  if (fuer) { fuer.focus({ preventScroll: true }); bewegen(d, { opacity: 0 }, { opacity: 1 }, 200); }
  else bewegen(d, { transform: 'translateY(100%)' }, { transform: 'none' }, 380);
}
// Solange die Tastatur offen ist, füllt ein Bogen genau den sichtbaren Rest darüber.
function tastaturPruefen() {
  const sicht = visualViewport, hoehe = document.documentElement.clientHeight;
  const offen = !!sicht && sicht.scale < 1.05 && hoehe - sicht.height > 120;
  const neu = offen !== document.documentElement.classList.contains('tastatur');
  document.documentElement.classList.toggle('tastatur', offen);
  if (!offen) return;
  document.documentElement.style.setProperty('--sicht-oben', sicht.offsetTop + 'px');
  document.documentElement.style.setProperty('--sicht-hoehe', sicht.height + 'px');
  const feld = document.activeElement, d = feld?.closest?.('dialog[open]');
  if (!neu || !d) return;
  if (feld.id === 'titel') { d.scrollTop = 0; return; }
  const f = feld.getBoundingClientRect(), b = d.getBoundingClientRect();
  if (f.bottom > b.bottom - 12) d.scrollTop += f.bottom - b.bottom + 12;
  else if (f.top < b.top + 12) d.scrollTop -= b.top + 12 - f.top;
}
self.visualViewport?.addEventListener('resize', tastaturPruefen);
self.visualViewport?.addEventListener('scroll', tastaturPruefen);
function zu(d) {
  if (!d.open || d.classList.contains('geht')) return;
  const a = bewegen(d, { transform: 'none' }, { transform: 'translateY(100%)' }, 220, { easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  if (!a) { d.close(); return; }
  d.classList.add('geht');
  d.schliesst = a;
  a.onfinish = () => { d.close(); d.classList.remove('geht'); a.cancel(); };
}

/* ---------- Cover ---------- */

// Feld "bild" eines Eintrags: null = noch nicht gesucht, '' = ohne Cover,
// 'eigen' = eigenes Foto in der IndexedDB, sonst die Adresse des Bildes.
const COVER_QUELLEN = /^https:\/\/((upload|thumb)\.wikimedia\.org|static\.tvmaze\.com|covers\.openlibrary\.org)\//;
const eigeneBilder = new Map();

const coverQuelle = e => e.bild === 'eigen' ? eigeneBilder.get(e.id) : e.bild;
const coverHtml = (e, src = coverQuelle(e)) => `<span class="cover ${e.art}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[e.art]}</svg>${src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : ''}</span>`;
function coverZeigen(e) {
  const id = CSS.escape(e.id);
  document.querySelectorAll(`[data-id="${id}"] .cover, [data-dazu="${id}"] .cover`).forEach(c => {
    c.outerHTML = coverHtml(e);
  });
}
// Lädt ein Bild nicht, bleibt der farbige Platzhalter mit Icon stehen.
document.addEventListener('error', e => {
  if (!e.target.matches?.('.cover img')) return;
  const src = e.target.src;
  e.target.remove();
  self.caches?.open('jt-cover').then(c => c.delete(src)).catch(() => {});
}, true);

// Fehler mit "warten" sind vorübergehend, danach lohnt ein neuer Versuch.
const spaeter = (text, sekunden) => Object.assign(new Error(text), { warten: sekunden });
const antworten = new Map(); // Wiederholungen fragen nur nach, was noch fehlt
async function holen(url) {
  if (antworten.has(url)) return structuredClone(antworten.get(url));
  let r;
  try { r = await fetch(url, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) }); }
  // Bei Überlastung fehlen oft die CORS-Angaben, der Browser meldet dann nur einen Netzfehler.
  catch (f) { throw navigator.onLine ? spaeter(f.message, 60) : f; }
  if (r.status === 429) throw spaeter('Zu viele Anfragen', Math.min(300, +r.headers.get('Retry-After') || 60));
  if (!r.ok) throw new Error(r.status);
  const daten = await r.json();
  if (daten.error) throw spaeter(daten.error.code, 20); // Wikipedia meldet "zu beschäftigt" mit Status 200
  antworten.set(url, daten);
  return structuredClone(daten);
}
let wikiPause = 0; // Bis dahin will Wikipedia nichts von uns hören.
async function wiki(sprache, p) {
  const rest = wikiPause - Date.now();
  if (rest > 0) throw Object.assign(spaeter('Pause', Math.ceil(rest / 1000)), { pause: true });
  try { return await wikiHolen(sprache, p); }
  catch (f) { if (f.warten) wikiPause = Date.now() + f.warten * 1000; throw f; }
}
const wikiHolen = (sprache, p) => holen(`https://${sprache}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', ...p }));
const WIKI = {
  film: { en: 'film', de: 'Film', passt: /film|movie/i },
  serie: { en: 'television series', de: 'Fernsehserie', passt: /series|television|anime|sitcom|show/i },
  spiel: { en: 'video game', de: 'Computerspiel', passt: /game/i },
  buch: { en: 'novel', de: 'Roman', passt: /novel|book|manga|comic|memoir|play|story|trilogy|literature|fairy tale|biography/i },
};

const WIKI_BILD = { prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: 330, pilicense: 'any', pilimit: 50 };
const wikiPasst = (w, s) => !!s.thumbnail && w.passt.test(`${s.description || ''} ${s.title.match(/\(.*\)/) || ''}`);

// Fragt bis zu 50 Seitentitel auf einmal ab und liefert zu jedem die Seite, auf der er landet.
async function wikiSeiten(sprache, titel, p) {
  const seiten = new Map();
  for (let i = 0; i < titel.length; i += 50) {
    const { query = {} } = await wiki(sprache, { titles: titel.slice(i, i + 50).join('|'), redirects: 1, ...p });
    const weiter = new Map([...(query.normalized || []), ...(query.redirects || [])].map(x => [x.from, x.to]));
    const nachTitel = new Map((query.pages || []).filter(s => !s.missing && !s.invalid).map(s => [s.title, s]));
    for (const t of titel.slice(i, i + 50)) {
      let ziel = t;
      for (let n = 0; n < 4 && weiter.has(ziel); n++) ziel = weiter.get(ziel);
      if (nachTitel.has(ziel)) seiten.set(t, nachTitel.get(ziel));
    }
  }
  return seiten;
}
// Schlägt viele Titel gemeinsam nach, erst in der englischen Wikipedia, dann über die deutsche.
// Das braucht für 25 Einträge zwei bis vier Anfragen statt bis zu 75.
async function wikiNachschlagen(eintraege) {
  const gefunden = new Map();
  const namen = (e, sprache) => /[|#<>[\]{}]/.test(e.titel) ? [] : [`${e.titel} (${WIKI[e.art][sprache]})`, e.titel];
  const alle = (liste, sprache) => [...new Set(liste.flatMap(e => namen(e, sprache)))];
  const en = await wikiSeiten('en', alle(eintraege, 'en'), WIKI_BILD);
  const merken = (e, seite) => { if (seite && !gefunden.has(e.id) && wikiPasst(WIKI[e.art], seite)) gefunden.set(e.id, seite.thumbnail.source.split('?')[0]); };
  for (const e of eintraege) for (const n of namen(e, 'en')) merken(e, en.get(n));
  const offen = eintraege.filter(e => !gefunden.has(e.id));
  if (!offen.length) return gefunden;
  const de = await wikiSeiten('de', alle(offen, 'de'), { prop: 'langlinks', lllang: 'en', lllimit: 'max' });
  const englisch = n => de.get(n)?.langlinks?.[0]?.title;
  const ziele = [...new Set(alle(offen, 'de').map(englisch).filter(Boolean))];
  const uebersetzt = await wikiSeiten('en', ziele, WIKI_BILD);
  for (const e of offen) for (const n of namen(e, 'de')) merken(e, uebersetzt.get(englisch(n)));
  return gefunden;
}

// Poster und Cover gibt es fast nur in der englischen Wikipedia. Deutsche Titel
// werden deshalb in der deutschen gesucht und über den Sprachlink übersetzt,
// aber nur, wenn der Titel nicht schon in der englischen steht (spart Anfragen).
async function wikiCover(kategorie, titel, gruendlich) {
  const w = WIKI[kategorie], bild = WIKI_BILD;
  const nachRang = d => (d.query?.pages || []).sort((a, b) => a.index - b.index);
  const alsTreffer = (seiten, deutsch = new Map()) => seiten
    .filter(s => wikiPasst(w, s))
    .map(s => ({ url: s.thumbnail.source.split('?')[0], namen: [s.title, deutsch.get(s.title)].filter(Boolean), info: s.description || '' }));
  const treffer = alsTreffer(nachRang(await wiki('en', { generator: 'search', gsrsearch: `${titel} ${w.en}`, gsrlimit: 10, ...bild })));
  if (!gruendlich && besterTreffer(titel, treffer)) return treffer;
  const de = await wiki('de', { generator: 'search', gsrsearch: `${titel} ${w.de}`, gsrlimit: 6, prop: 'langlinks', lllang: 'en', lllimit: 'max' });
  const deutsch = new Map(nachRang(de).filter(s => s.langlinks?.[0]).map(s => [s.langlinks[0].title, s.title]));
  if (!deutsch.size) return treffer;
  const d = await wiki('en', { titles: [...deutsch.keys()].join('|'), redirects: 1, ...bild });
  for (const r of d.query?.redirects || []) if (deutsch.has(r.from)) deutsch.set(r.to, deutsch.get(r.from));
  return [...alsTreffer(d.query?.pages || [], deutsch), ...treffer];
}
async function serienCover(titel) {
  const serien = await holen('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(titel));
  // TVmaze kennt auch deutsche Titel, nennt aber nur den Originaltitel. Bei genau einem Treffer passt er.
  const eindeutig = serien.length === 1 && titel.trim().includes(' ');
  return serien.filter(t => t.show.image?.medium).map(({ show }) => ({
    url: show.image.medium.replace(/^http:/, 'https:'), namen: eindeutig ? [show.name, titel] : [show.name], info: (show.premiered || '').slice(0, 4),
  }));
}
const buchCover = async titel => ((await holen('https://openlibrary.org/search.json?limit=10&fields=title,author_name,cover_i,first_publish_year&q=' + encodeURIComponent(titel))).docs || [])
  .filter(b => b.cover_i)
  .map(b => ({ url: `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`, namen: [b.title], info: b.author_name?.[0] || '' }));

// Liefert Treffer aus allen Quellen, die geantwortet haben. "fehler" ist gesetzt, wenn eine ausfiel.
// Gründlich (von Hand) fragt alle, sonst reicht der erste sichere Treffer.
async function coverSuche(kategorie, titel, gruendlich) {
  const quellen = [() => wikiCover(kategorie, titel, gruendlich)];
  if (kategorie === 'serie') quellen.unshift(() => serienCover(titel));
  if (kategorie === 'buch') quellen.unshift(() => buchCover(titel));
  const treffer = new Map();
  let fehler = null;
  for (const quelle of quellen) {
    try { for (const t of await quelle()) if (COVER_QUELLEN.test(t.url) && !treffer.has(t.url)) treffer.set(t.url, t); }
    catch (f) { fehler = f; }
    if (!gruendlich && besterTreffer(titel, [...treffer.values()])) break;
  }
  return { treffer: [...treffer.values()], fehler };
}

const vereinfacht = t => t.replace(/\(.*?\)/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Sicherer Treffer: sieht nach demselben Titel aus.
function besterTreffer(titel, treffer) {
  const t = vereinfacht(titel), worte = t.split(' ');
  if (!t) return null;
  const namen = x => x.namen.map(vereinfacht);
  const gleich = x => x.namen.some(n => n.trim().toLowerCase() === titel.trim().toLowerCase());
  return treffer.find(gleich) || treffer.find(x => namen(x).includes(t))
    || (worte.length > 1 && treffer.find(x => namen(x).some(n => { const m = new Set(n.split(' ')); return worte.every(w => m.has(w)); })))
    || null;
}

const coverAn = () => { try { return localStorage.getItem(SCHLUESSEL + '-cover') !== 'aus'; } catch { return true; } };
// Gibt es keinen sicheren Treffer, zählt der ähnlichste, solange er wenigstens ein Drittel der Wörter teilt.
const FUELLWORT = /^(der|die|das|des|dem|den|ein|eine|und|von|vom|the|a|an|of|and|in|im|to)$/;
function aehnlichster(titel, treffer) {
  const worte = t => { const alle = vereinfacht(t).split(' ').filter(Boolean), kern = alle.filter(w => !FUELLWORT.test(w)); return new Set(kern.length ? kern : alle); };
  const zahlen = w => [...w].filter(x => /^\d+$/.test(x)).join();
  const a = worte(titel);
  const wert = name => {
    const b = worte(name), gemeinsam = [...a].filter(w => b.has(w)).length;
    return 2 * gemeinsam / (a.size + b.size || 1) * (zahlen(a) === zahlen(b) ? 1 : .6);
  };
  let bester = null, hoch = 1 / 3;
  for (const t of treffer) { const w = Math.max(...t.namen.map(wert)); if (w > hoch) { hoch = w; bester = t; } }
  return bester;
}

// Jede Spur arbeitet für sich, damit eine Pause bei Wikipedia Serien und Bücher nicht aufhält.
const SPUREN = [['film', 'spiel'], ['serie'], ['buch']];
const laeuft = new Set(), nachgeschlagen = new Set();
const wartet = new Map(); // id -> { ab, versuche } nach einem Fehler
const ruhe = ms => new Promise(r => setTimeout(r, ms));
const ohneSuche = () => daten.eintraege.filter(e => e.bild === null);
function coverNachholen() {
  if (!coverAn() || navigator.onLine === false) return;
  for (const arten of SPUREN) if (!laeuft.has(arten)) {
    laeuft.add(arten);
    coverSpur(arten).catch(() => {}).finally(() => { laeuft.delete(arten); coverFortschritt(); });
  }
  coverFortschritt();
}
function coverSetzen({ id, titel, art: kategorie }, url) {
  const e = daten.eintraege.find(x => x.id === id);
  // Inzwischen von Hand gewählt, umbenannt oder gelöscht: nichts tun.
  if (!e || e.bild !== null || e.titel !== titel || e.art !== kategorie) return;
  e.bild = url;
  if (schreiben()) coverZeigen(e);
  coverFortschritt();
}
async function coverSpur(arten) {
  let fehlversuche = 0;
  while (fehlversuche < 6 && coverAn()) {
    const offen = ohneSuche().filter(e => arten.includes(e.art) && (wartet.get(e.id)?.versuche || 0) < 4);
    if (!offen.length) return;
    // Filme und Spiele zuerst gesammelt nachschlagen, den Rest danach einzeln suchen.
    const gruppe = arten.includes('film') ? offen.filter(e => !nachgeschlagen.has(e.id)).slice(0, 25).map(e => ({ ...e })) : [];
    if (gruppe.length) {
      try {
        const gefunden = await wikiNachschlagen(gruppe);
        for (const e of gruppe) { nachgeschlagen.add(e.id); if (gefunden.has(e.id)) coverSetzen(e, gefunden.get(e.id)); }
        fehlversuche = 0;
        await ruhe(1500);
      } catch (f) {
        if (!f.pause) fehlversuche++;
        await ruhe((f.warten || 20) * 1000);
      }
      continue;
    }
    const ab = e => wartet.get(e.id)?.ab || 0;
    const naechster = offen.reduce((a, b) => ab(b) < ab(a) ? b : a);
    if (ab(naechster) > Date.now()) { await ruhe(ab(naechster) - Date.now()); continue; }
    const e = { ...naechster };
    const { treffer, fehler } = await coverSuche(e.art, e.titel);
    const sicher = besterTreffer(e.titel, treffer);
    if (sicher || !fehler) {
      fehlversuche = 0;
      coverSetzen(e, (sicher || aehnlichster(e.titel, treffer))?.url || '');
    } else {
      if (!fehler.pause) fehlversuche++;
      wartet.set(e.id, { ab: Date.now() + (fehler.warten || 60) * 1000, versuche: (wartet.get(e.id)?.versuche || 0) + (fehler.pause ? 0 : 1) });
    }
    // Rücksicht auf die Dienste: gemächlich fragen.
    await ruhe(1500);
  }
}
function coverFortschritt() {
  const n = ohneSuche().length;
  $('coverOffen').hidden = !n || !coverAn();
  $('coverOffen').textContent = `Noch ${n} Cover offen. ${laeuft.size ? 'Die Suche läuft, solange die App offen ist.' : 'Die Suche geht beim nächsten Öffnen weiter.'}`;
}
// Frühere Versionen haben bei unsicheren Treffern "ohne Cover" eingetragen. Diese einmal neu suchen.
// Wer später selbst "Ohne Cover" gewählt hat, hat den Eintrag bearbeitet, der bleibt so.
function coverNeuPruefen() {
  const k = SCHLUESSEL + '-cover-stand';
  try {
    if (localStorage.getItem(k)) return;
    for (const e of daten.eintraege) if (e.bild === '' && e.geaendert <= e.erstellt) e.bild = null;
    if (schreiben()) localStorage.setItem(k, '15');
  } catch {}
}
const coverWeiter = () => { wartet.clear(); coverNachholen(); };
addEventListener('online', coverWeiter);
document.addEventListener('visibilitychange', () => { if (!document.hidden) coverWeiter(); });

/* ---------- Vorschläge beim Tippen ---------- */

const vorschlaegeAn = () => { try { return localStorage.getItem(SCHLUESSEL + '-vorschlaege') !== 'aus'; } catch { return true; } };
// Woran die Kurzbeschreibung der deutschen Wikipedia ("Film von Ridley Scott (1979)") die Kategorie verrät.
// "film\b" lässt Filmregisseure, Filmfestivals und Filmreihen draußen.
const VORSCHLAG_PASST = {
  film: t => /film\b|movie|film(komödie|drama|biogra|epos|musical)|kriminalfilm|tatort/i.test(t),
  serie: t => /serie\b|sitcom|anime|sendung\b|show\b/i.test(t),
  spiel: t => /(computer|video|online|rollen|handy|strategie|action|renn|aufbau|brett)-?spiel/i.test(t),
  buch: t => /roman\b|buch\b|novelle|erzählung|drama\b|theaterstück|comic|manga|sachbuch|tragödie|komödie|trilogie|werk von|stück von/i.test(t) && !/film|serie/i.test(t),
};
async function wikiVorschlaege(kategorie, text) {
  const fest = { prop: 'description|langlinks', lllang: 'en', lllimit: 'max', redirects: 1 };
  const lesen = d => (d.query?.pages || []).sort((a, b) => a.index - b.index)
    .filter(s => VORSCHLAG_PASST[kategorie](`${s.description || ''} ${s.title.match(/\(.*\)/) || ''}`))
    .map(s => ({ titel: s.title.replace(/\s*\([^)]*\)$/, ''), info: s.description || '', englisch: s.langlinks?.[0]?.title }));
  const liste = lesen(await wiki('de', { generator: 'prefixsearch', gpssearch: text, gpslimit: 30, ...fest }));
  if (liste.length >= 3 || text.length < 4) return liste;
  // Wenig gefunden: auch Titel, in denen das Getippte weiter hinten steht.
  const worte = vereinfacht(text).split(' ');
  const passt = t => { const w = vereinfacht(t).split(' '); return worte.every(x => w.some(y => y.startsWith(x))); };
  try { return [...liste, ...lesen(await wiki('de', { generator: 'search', gsrsearch: `${text} ${WIKI[kategorie].de}`, gsrlimit: 15, ...fest })).filter(v => passt(v.titel))]; }
  catch { return liste; }
}
const WEITERE_VORSCHLAEGE = {
  serie: async text => (await serienCover(text)).map(t => ({ titel: t.namen[0], info: ['Serie', t.info].filter(Boolean).join(', '), cover: t.url })),
  buch: async text => (await buchCover(text)).map(t => ({ titel: t.namen[0], info: t.info, cover: t.url })),
};

/* Eigene Fotos */
const bilderDb = new Promise((ok, nein) => {
  const r = indexedDB.open(SCHLUESSEL, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('bilder');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => nein(r.error);
});
bilderDb.catch(() => {});
const bilderTun = async (modus, fn) => {
  const t = (await bilderDb).transaction('bilder', modus), r = fn(t.objectStore('bilder'));
  return new Promise((ok, nein) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => nein(t.error); });
};
async function bildMerken(id, url) { await bilderTun('readwrite', b => b.put(url, id)); eigeneBilder.set(id, url); }
async function bilderLaden() {
  const [ids, urls] = await Promise.all([bilderTun('readonly', b => b.getAllKeys()), bilderTun('readonly', b => b.getAll())]);
  const benutzt = new Map(daten.eintraege.filter(e => e.bild === 'eigen').map(e => [e.id, e]));
  ids.forEach((id, i) => {
    if (benutzt.has(id)) { eigeneBilder.set(id, urls[i]); coverZeigen(benutzt.get(id)); }
    else if (daten.eintraege.length) bilderTun('readwrite', b => b.delete(id)).catch(() => {});
  });
}
async function verkleinern(datei) {
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const f = Math.min(1, 400 / img.naturalWidth, 600 / img.naturalHeight), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .82);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- Daten ---------- */

const leer = () => ({ skala: SKALA, eintraege: [], raenge: {}, backupAm: null, seitBackup: 0 });

// Prüft Daten aus Speicher oder Backup und übernimmt nur gültige Felder.
function pruefen(roh) {
  if (!roh || !Array.isArray(roh.eintraege)) return null;
  const alteSkala = roh.skala !== SKALA;
  const gesehen = new Set();
  const eintraege = roh.eintraege.flatMap(e => {
    if (!e || !Object.hasOwn(ARTEN, e.art) || typeof e.titel !== 'string' || !e.titel.trim() || !Number.isInteger(e.jahr)) return [];
    const id = typeof e.id === 'string' && e.id && !gesehen.has(e.id) ? e.id : neueId();
    gesehen.add(id);
    return [{
      id, art: e.art, titel: e.titel.trim(), jahr: e.jahr,
      datum: /^\d{4}-\d\d-\d\d$/.test(e.datum) ? e.datum : null,
      note: alteSkala ? umrechnen(e.note) : gueltigeNote(e.note),
      note10: gueltig(alteSkala ? e.note : e.note10, 10), // ursprüngliche Bewertung vor der Umrechnung
      notiz: typeof e.notiz === 'string' ? e.notiz : '',
      stern: e.stern === true,
      bild: e.bild === '' || e.bild === 'eigen' || COVER_QUELLEN.test(e.bild) ? e.bild : null,
      erstellt: Number(e.erstellt) || 0, geaendert: Number(e.geaendert) || 0,
    }];
  });
  const raenge = {};
  for (const [k, r] of Object.entries(roh.raenge || {})) {
    if (/^\d+\|(alle|film|serie|spiel|buch)\|(top|flop)$/.test(k) && Array.isArray(r?.ids))
      raenge[k] = { ids: r.ids.filter(i => typeof i === 'string').slice(0, PLAETZE), stand: Number(r.stand) || 0 };
  }
  return { skala: SKALA, eintraege, raenge, backupAm: Number(roh.backupAm) || null, seitBackup: Number(roh.seitBackup) || 0 };
}

function lesen() {
  let text = null;
  try { text = localStorage.getItem(SCHLUESSEL); } catch { return leer(); }
  if (!text) return leer();
  try { const d = pruefen(JSON.parse(text)); if (d) return d; } catch {}
  // Unlesbares nicht überschreiben, sondern beiseitelegen.
  try { localStorage.setItem(`${SCHLUESSEL}-defekt-${Date.now()}`, text); } catch {}
  return leer();
}

function schreiben() {
  try { localStorage.setItem(SCHLUESSEL, JSON.stringify(daten)); return true; }
  catch { melden('Speichern fehlgeschlagen. Bitte sofort ein Backup machen.'); return false; }
}

let daten = lesen();
let ansicht = 'liste', jahr = jetztJahr(), art = 'alle', rang = 'top';
let modus = null; // 'eigen' oder 'note', null: eigene Liste zeigen, sobald es eine gibt

function aendern(fn, n = 1) {
  fn();
  daten.seitBackup += n;
  const ok = schreiben();
  zeichnen();
  coverNachholen();
  return ok;
}

const imJahr = (j = jahr, a = art) => daten.eintraege.filter(e => e.jahr === j && (a === 'alle' || e.art === a));

/* ---------- Ranglisten ---------- */

// Zwei Listen nebeneinander: die eigene (daten.raenge) und die reine Rechnung nach Bewertung.
const rangKey = () => `${jahr}|${art}|${rang}`;
const eigeneGibtEs = () => !!daten.raenge[rangKey()];
const zeigtEigene = () => modus ? modus === 'eigen' : eigeneGibtEs();

function eigeneListe() {
  const pool = new Map(imJahr().map(e => [e.id, e]));
  return (daten.raenge[rangKey()]?.ids || []).map(i => pool.get(i)).filter(Boolean);
}

function nachBewertung() {
  const alle = imJahr().filter(e => e.note).sort((a, b) => b.note - a.note || a.titel.localeCompare(b.titel, 'de'));
  // Unter 20 Bewertungen wird geteilt, damit nichts zugleich Top und Flop ist.
  const n = Math.min(PLAETZE, rang === 'top' ? Math.ceil(alle.length / 2) : Math.floor(alle.length / 2));
  if (!n) return [];
  return rang === 'top' ? alle.slice(0, n) : alle.slice(-n).reverse();
}

const rangliste = () => zeigtEigene() ? eigeneListe() : nachBewertung();
const rangSetzen = ids => { modus = 'eigen'; aendern(() => { daten.raenge[rangKey()] = { ids: ids.slice(0, PLAETZE), stand: Date.now() }; }); };
// Nimmt eine Änderung an genau dieser Liste zurück, auch wenn inzwischen eine andere offen ist.
const rangZurueck = () => { const k = rangKey(), alt = daten.raenge[k]; return () => aendern(() => { daten.raenge[k] = alt; }); };

/* ---------- Anzeige ---------- */

const datumText = e => e.datum ? new Date(e.datum + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }) : '';
const zusatz = e => [art === 'alle' ? ARTEN[e.art].name : '', datumText(e), e.notiz].filter(Boolean).join(' · ');
const STERN = '<svg class="stern" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4-5.7-3.1-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';
const titelHtml = e => `<strong>${esc(e.titel)}${e.stern ? `&nbsp;${STERN}<span class="vorlesen">, mit Sternchen</span>` : ''}</strong>`;
const noteHtml = e => e.note ? `<span class="note">${notenText(e.note)}</span>` : '<span class="note offen">offen</span>';

const REITER = ['liste', 'rang', 'statistik', 'daten'];
let zuletzt = null, still = true; // still: Der ganze Bereich gleitet schon, Zeilen bewegen sich nicht extra

function zeichnen() {
  const reiter = REITER.indexOf(ansicht);
  const richtung = !zuletzt ? 0 : Math.sign(reiter - zuletzt.reiter || jahr - zuletzt.jahr);
  still = !zuletzt || richtung !== 0;

  if (zuletzt?.jahr !== jahr) {
    const alt = String(zuletzt?.jahr ?? ''), r = Math.sign(jahr - (zuletzt?.jahr ?? jahr));
    $('jahr').setAttribute('aria-label', jahr);
    $('jahr').innerHTML = [...String(jahr)].map(z => `<span>${z}</span>`).join('');
    if (r) [...$('jahr').children].forEach((z, i) => { if (z.textContent !== alt[i]) bewegen(z, { opacity: 0, transform: `translateY(${r * 55}%)` }, { opacity: 1, transform: 'none' }, 380, { easing: FEDER }); });
  }
  $('jahrVor').disabled = jahr >= jetztJahr();
  const mengen = Object.keys(ARTEN).map(a => imJahr(jahr, a).length), max = Math.max(...mengen, 1);
  $('alle').textContent = `Alle ${mengen.reduce((a, b) => a + b)}`;
  $('alle').setAttribute('aria-pressed', art === 'alle');
  Object.keys(ARTEN).forEach((a, i) => {
    const b = $('podest').children[i], zahl = b.querySelector('b');
    b.style.height = 88 + 78 * mengen[i] / max + 'px';
    b.classList.toggle('blass', art !== 'alle' && art !== a);
    b.setAttribute('aria-pressed', art === a);
    if (zuletzt && zahl.textContent !== String(mengen[i])) bewegen(zahl, { transform: 'scale(1.35)' }, { transform: 'none' }, 420, { easing: FEDER });
    zahl.textContent = mengen[i];
    zahl.classList.toggle('lang', mengen[i] > 99);
    if (!zuletzt) bewegen(b, { transform: 'translateY(100%)' }, { transform: 'none' }, 520, { delay: i * 60 });
  });
  for (const v of REITER) $('ansicht-' + v).hidden = v !== ansicht;
  $('kopf').hidden = ansicht === 'daten' || ansicht === 'statistik';
  document.querySelectorAll('[data-ansicht]').forEach(b => b.dataset.ansicht === ansicht ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  strichSetzen();
  if (ansicht === 'daten') backupGesehen();
  $('punkt').hidden = !backupFaellig();
  ({ liste: zeichneListe, rang: zeichneRang, statistik: zeichneStatistik, daten: zeichneDaten })[ansicht]();
  if (richtung) bewegen($('ansicht-' + ansicht), { opacity: 0, transform: `translateX(${richtung * 32}px)` }, { opacity: 1, transform: 'none' }, 300);
  zuletzt = { reiter, jahr };
  still = false;
}

function strichSetzen() {
  const b = document.querySelector('nav [aria-current]');
  $('strich').style.width = b.offsetWidth + 'px';
  $('strich').style.transform = `translateX(${b.offsetLeft}px)`;
}
addEventListener('resize', strichSetzen);

// Schiebt die Markierung eines Umschalters unter den gewählten Knopf.
function markieren(gruppe, gewaehlt) {
  [...gruppe.children].forEach((b, i) => {
    const an = gewaehlt(b);
    b.setAttribute('aria-pressed', an);
    if (an) gruppe.style.setProperty('--i', i);
  });
  gruppe.style.setProperty('--n', gruppe.children.length);
}

function zeichneListe() { gleiten($('liste'), listeBauen, still); }
function listeBauen() {
  const alle = imJahr(), q = $('suche').value.trim().toLocaleLowerCase('de'), s = $('sortierung').value;
  let treffer = alle.filter(e => !q || (e.titel + ' ' + e.notiz).toLocaleLowerCase('de').includes(q));
  if (s === 'offen') treffer = treffer.filter(e => !e.note);
  if (s === 'stern') treffer = treffer.filter(e => e.stern);
  const titel = (a, b) => a.titel.localeCompare(b.titel, 'de');
  treffer.sort({
    datum: (a, b) => (b.datum || '').localeCompare(a.datum || '') || b.erstellt - a.erstellt,
    gut: (a, b) => (b.note || 0) - (a.note || 0) || titel(a, b),
    schlecht: (a, b) => (a.note || 11) - (b.note || 11) || titel(a, b),
    titel, offen: titel, stern: titel,
  }[s]);
  document.querySelector('.werkzeug').hidden = !alle.length;
  if (treffer.length) {
    $('liste').innerHTML = treffer.map(e => `<li><button class="zeile" data-id="${esc(e.id)}">${coverHtml(e)}<span>${titelHtml(e)}<small>${esc(zusatz(e))}</small></span>${noteHtml(e)}</button></li>`).join('');
    return;
  }
  const was = art === 'alle' ? 'Einträge' : ARTEN[art].viele;
  const vorjahr = Math.max(...daten.eintraege.map(e => e.jahr).filter(j => j < jahr));
  $('liste').innerHTML = alle.length
    ? `<li class="leer">${s === 'offen' && !q ? 'Alles bewertet.' : s === 'stern' && !q ? 'Noch keine Sternchen vergeben. Tippe dafür auf einen Eintrag und dann auf „Sternchen“.' : 'Nichts gefunden.'}</li>`
    : `<li class="leer"><h2>Noch keine ${was} für ${jahr}</h2><p>Tippe unten auf +, um den ersten Eintrag anzulegen.</p><div class="knoepfe"><button data-sammeln>Mehrere nachtragen</button>${vorjahr > 0 ? `<button data-jahr="${vorjahr}">${vorjahr} ansehen</button>` : ''}</div></li>`;
}

function zeichneRang() {
  const eigen = zeigtEigene(), da = eigeneGibtEs(), liste = rangliste(), alle = imJahr();
  const bewertet = alle.filter(e => e.note).length, k = rang === 'top' ? 'Top 10' : 'Flop 10';
  markieren($('modus'), b => (b.dataset.modus === 'eigen') === eigen);
  markieren($('rangwahl'), b => b.dataset.rang === rang);
  $('rangTitel').textContent = rangName();
  const neue = da ? alle.filter(e => e.erstellt > daten.raenge[rangKey()].stand).length : 0;
  $('rangHinweis').textContent =
    !alle.length ? 'Sobald du Einträge anlegst, kannst du hier deine Liste bauen.'
    : eigen ? (!da ? `Hier legst du deine ${k} selbst fest, unabhängig von der Bewertung.`
      : 'Zieh am Griff ≡, um die Reihenfolge zu ändern.' + (neue ? ` Seit der letzten Änderung ${neue === 1 ? 'kam 1 Eintrag' : `kamen ${neue} Einträge`} dazu.` : ''))
    : !bewertet ? 'Sobald du Einträge bewertest, entsteht hier eine Liste.'
    : (bewertet < 2 * PLAETZE ? `Ab ${2 * PLAETZE} bewerteten Einträgen sind Top und Flop voll, bisher sind es ${bewertet}. ` : '') + 'Bei gleicher Bewertung gilt das Alphabet.';
  gleiten($('rangliste'), () => { $('rangliste').innerHTML = liste.map((e, i) => `<li data-id="${esc(e.id)}"><span class="rangbild">${coverHtml(e)}<span class="platz ${e.art}">${i + 1}</span></span><span>${titelHtml(e)}<small>${esc(zusatz(e))}</small></span>${noteHtml(e)}${eigen ? `<span class="aktion"><button data-weg aria-label="${esc(e.titel)} entfernen">×</button><button class="griff" aria-label="${esc(e.titel)} verschieben, Pfeiltasten hoch und runter">≡</button></span>` : ''}</li>`).join(''); }, still);
  $('rangStart').hidden = !eigen || da || !alle.length;
  $('ausBewertung').hidden = !bewertet;
  $('rangTeilen').hidden = !liste.length;
  $('rangWeg').hidden = !eigen || !da;
  $('kandidatenBlock').hidden = !eigen || !da;
  if (!eigen || !da) return;
  const drin = new Set(liste.map(e => e.id));
  const rest = alle.filter(e => !drin.has(e.id)).sort((a, b) => (rang === 'top' ? (b.note || 0) - (a.note || 0) : (a.note || 11) - (b.note || 11)) || a.titel.localeCompare(b.titel, 'de'));
  $('kandidatenTitel').textContent = liste.length >= PLAETZE ? 'Alle 10 Plätze sind belegt' : `Antippen für Platz ${liste.length + 1}`;
  gleiten($('kandidaten'), () => { $('kandidaten').innerHTML = liste.length >= PLAETZE ? '<li class="leer">Entferne einen Titel mit ×, um einen anderen aufzunehmen.</li>'
    : rest.map(e => `<li><button class="zeile" data-dazu="${esc(e.id)}">${coverHtml(e)}<span>${titelHtml(e)}<small>${esc(zusatz(e))}</small></span>${noteHtml(e)}</button></li>`).join('') || '<li class="leer">Keine weiteren Einträge.</li>'; }, still);
}

const rangName = () => `${rang === 'top' ? 'Top' : 'Flop'} 10 ${art === 'alle' ? 'gesamt' : ARTEN[art].viele} ${jahr}`;
// Erinnert höchstens einmal im Monat. Der Punkt verschwindet, sobald Backup offen war.
let erinnertAm = 0;
try { erinnertAm = JSON.parse(localStorage.getItem('jahrestracker-gesehen'))?.am || 0; } catch {}
const backupFaellig = () => daten.seitBackup > 0 && Date.now() - Math.max(daten.backupAm || 0, erinnertAm) > 30 * 864e5;
function backupGesehen() {
  if (!backupFaellig()) return;
  erinnertAm = Date.now();
  try { localStorage.setItem('jahrestracker-gesehen', JSON.stringify({ am: erinnertAm })); } catch {}
}

function zeichneDaten() {
  const n = daten.eintraege.length;
  $('backupStand').textContent = !n ? 'Noch keine Einträge.' :
    `${anzahl(n, 'Eintrag', 'Einträge')}. ` + (daten.backupAm
      ? `Letztes Backup am ${new Date(daten.backupAm).toLocaleDateString('de-DE')}, seitdem ${anzahl(daten.seitBackup, 'Änderung', 'Änderungen')}.`
      : 'Noch kein Backup gemacht.');
  $('sichern').disabled = !n;
  $('coverAuto').checked = coverAn();
  coverFortschritt();
  $('installHinweis').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

/* ---------- Statistik ---------- */

// Für diese Jahre sind die Listen unvollständig, deshalb zählen sie nicht mit.
// Ausnahme sind Sternchen: Die gibt es für besondere Einträge, egal aus welchem Jahr.
const OHNE_STATISTIK = [2025, 2026];
let statistikJahr = null; // null: alle Jahre

const schnitt = liste => {
  const b = liste.filter(e => e.note);
  return b.length ? (b.reduce((s, e) => s + e.note, 0) / b.length).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–';
};

function zeichneStatistik() {
  const zaehlt = daten.eintraege.filter(e => !OHNE_STATISTIK.includes(e.jahr));
  const ausgelassen = daten.eintraege.length - zaehlt.length;
  const jahre = [...new Set(zaehlt.map(e => e.jahr))].sort((a, b) => b - a);
  if (!jahre.includes(statistikJahr)) statistikJahr = null;
  $('statistikJahr').hidden = !jahre.length;
  $('statistikJahr').innerHTML = '<option value="">Alle Jahre</option>' + jahre.map(j => `<option${j === statistikJahr ? ' selected' : ''}>${j}</option>`).join('');
  const fuss = ausgelassen ? `<p class="leise">${anzahl(ausgelassen, 'Eintrag', 'Einträge')} aus ${OHNE_STATISTIK.join(' und ')} ${ausgelassen === 1 ? 'zählt' : 'zählen'} hier nicht mit, weil diese Jahre unvollständig sind.${!statistikJahr && daten.eintraege.some(e => e.stern && OHNE_STATISTIK.includes(e.jahr)) ? ' Nur ihre Sternchen sind dabei.' : ''}</p>` : '';
  const sterne = daten.eintraege.filter(x => x.stern && (!statistikJahr || x.jahr === statistikJahr)).sort((a, b) => b.jahr - a.jahr || a.titel.localeCompare(b.titel, 'de'));
  const sterneJeArt = Object.entries(ARTEN).map(([a, x]) => [sterne.filter(y => y.art === a).length, x]).filter(([n]) => n).map(([n, x]) => anzahl(n, x.name, x.viele)).join(', ');
  const besondere = sterne.length ? `<h3>${STERN} ${sterne.length} mit Sternchen</h3><p>${sterneJeArt}</p><div class="coverstreifen">${sterne.map(x => `<button data-id="${esc(x.id)}">${coverHtml(x)}<small>${esc(x.titel)}${statistikJahr ? '' : `<br>${x.jahr}`}</small></button>`).join('')}</div>` : '';
  if (!zaehlt.length) {
    $('statistik').innerHTML = `${besondere}<p>Hier erscheint deine Auswertung, sobald du etwas für ${Math.max(2027, jetztJahr())} einträgst.</p><p>Auch frühere Jahre zählen mit, wenn du sie nachträgst.</p>${fuss}`;
    return;
  }
  const e = statistikJahr ? zaehlt.filter(x => x.jahr === statistikJahr) : zaehlt;
  const balken = (name, n, max, farbe = '', extra = '') => `<li><span>${name}</span><span class="spur"><i class="${farbe}" style="width:${n ? Math.max(2, 100 * n / max) : 0}%"></i></span><span><b>${n}</b>${extra}</span></li>`;
  const jeArt = Object.keys(ARTEN).map(a => e.filter(x => x.art === a)), maxArt = Math.max(...jeArt.map(l => l.length));
  const jeNote = STUFEN.map(n => e.filter(x => x.note === n).length).reverse(), maxNote = Math.max(...jeNote);
  const offen = e.filter(x => !x.note).length;
  let verlauf;
  if (statistikJahr) {
    const monate = Array(12).fill(0);
    e.forEach(x => { if (x.datum) monate[+x.datum.slice(5, 7) - 1]++; });
    const max = Math.max(...monate), ohne = e.filter(x => !x.datum).length;
    const lang = i => new Date(2000, i, 1).toLocaleDateString('de-DE', { month: 'long' });
    verlauf = max ? `<h3>Nach Monat</h3><ol class="monate">${monate.map((n, i) => `<li aria-label="${lang(i)}: ${n}"><b aria-hidden="true">${n || ''}</b><div><i style="height:${100 * n / max}%"></i></div><span aria-hidden="true">${lang(i)[0]}</span></li>`).join('')}</ol>${ohne ? `<p class="leise">${ohne} ohne Datum, deshalb hier nicht dabei.</p>` : ''}` : '';
  } else {
    const max = Math.max(...jahre.map(j => zaehlt.filter(x => x.jahr === j).length));
    verlauf = jahre.length < 2 ? '' : `<h3>Nach Jahr</h3><ul class="balken">${jahre.map(j => { const l = zaehlt.filter(x => x.jahr === j); return balken(j, l.length, max, '', l.some(x => x.note) ? `<small>Ø ${schnitt(l)}</small>` : ''); }).join('')}</ul>`;
  }
  $('statistik').innerHTML = `<dl class="zahlen"><div><dt>Einträge</dt><dd>${e.length}</dd></div>${maxNote ? `<div><dt>Ø Bewertung</dt><dd>${schnitt(e)}</dd></div><div><dt>Mit ${SKALA} bewertet</dt><dd>${jeNote[0]}</dd></div>` : ''}</dl>
    <h3>Nach Kategorie</h3><ul class="balken">${Object.entries(ARTEN).map(([a, x], i) => balken(x.viele, jeArt[i].length, maxArt, a, jeArt[i].some(y => y.note) ? `<small>Ø ${schnitt(jeArt[i])}</small>` : '')).join('')}</ul>
    ${besondere}
    ${maxNote ? `<h3>Nach Bewertung</h3><ul class="balken">${jeNote.map((n, i) => balken(`${notenText(SKALA - i / 2)} von ${SKALA}`, n, maxNote)).join('')}</ul>` : ''}${offen ? `<p class="leise">${anzahl(offen, 'Eintrag', 'Einträge')} ohne Bewertung.</p>` : ''}
    ${verlauf}${fuss}`;
  $('statistik').querySelectorAll('.spur i').forEach((b, i) => { b.style.transformOrigin = 'left'; bewegen(b, { transform: 'scaleX(0)' }, { transform: 'none' }, 500, { delay: i * 25 }); });
  $('statistik').querySelectorAll('.monate i').forEach((b, i) => { b.style.transformOrigin = 'bottom'; bewegen(b, { transform: 'scaleY(0)' }, { transform: 'none' }, 500, { delay: i * 25 }); });
}

let meldungTimer;
function melden(text, zurueck) {
  const [s, b] = $('meldung').children;
  s.textContent = text; b.hidden = !zurueck; $('meldung').hidden = false;
  bewegen($('meldung'), { opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }, 320);
  b.onclick = () => { $('meldung').hidden = true; zurueck(); };
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => { $('meldung').hidden = true; }, zurueck ? 7000 : 3500);
}

/* ---------- Eintrag anlegen und ändern ---------- */

let form = null; // { id, art, note, wann }

const artKnoepfe = aktiv => Object.entries(ARTEN).map(([k, a]) => `<button type="button" role="radio" class="${k}" data-art="${k}" aria-checked="${k === aktiv}">${a.name}</button>`).join('');

$('statistik').onclick = e => { const id = e.target.closest('[data-id]')?.dataset.id; if (id) bogenOeffnen(daten.eintraege.find(x => x.id === id)); };

function bogenOeffnen(e) {
  form = e ? { id: e.id, art: e.art, note: e.note, stern: e.stern, wann: e.datum ? 'datum' : 'jahr', bild: e.bild, foto: null }
    : { id: null, art: art === 'alle' ? 'film' : art, note: null, stern: false, bild: null, foto: null, wann: jahr === jetztJahr() ? 'heute' : 'jahr' };
  $('titel').value = e?.titel || '';
  $('notiz').value = e?.notiz || '';
  $('datum').value = e?.datum || (jahr === jetztJahr() ? heute() : `${jahr}-12-31`);
  $('nurJahr').value = e?.jahr || jahr;
  coverZuruecksetzen(); vorschlaegeWeg();
  $('bogenTitel').textContent = e ? 'Eintrag ändern' : 'Neuer Eintrag';
  $('naechster').hidden = !!e; $('loeschen').hidden = !e;
  $('noten').innerHTML = STUFEN.map(n => `<button type="button"${n % 1 ? ' class="halb"' : ''} data-note="${n}">${notenText(n)}</button>`).join('');
  bogenZeichnen();
  auf($('bogen'), e ? null : $('titel'));
}

function bogenZeichnen() {
  $('arten').innerHTML = artKnoepfe(form.art);
  $('wannLabel').textContent = ARTEN[form.art].wann;
  $('stern').setAttribute('aria-pressed', !!form.stern);
  $('noten').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.note === form.note));
  markieren($('wann'), b => b.dataset.wann === form.wann);
  $('datum').hidden = form.wann !== 'datum';
  $('nurJahr').hidden = form.wann !== 'jahr';
  formCoverZeichnen();
  doppeltPruefen();
}

function hinweis(text, fehler) {
  $('titelHinweis').textContent = text;
  $('titelHinweis').classList.toggle('fehler', !!fehler);
}

const gleich = (a, b) => a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de');
function doppeltPruefen() {
  const d = daten.eintraege.find(e => e.id !== form.id && e.art === form.art && gleich(e.titel, $('titel').value));
  hinweis(d ? `Schon ${d.jahr} eingetragen${d.note ? ` mit ${notenText(d.note)}` : ''}.` : '');
}

function formCoverZeichnen() {
  $('formCover').innerHTML = coverHtml({ id: form.id, art: form.art, bild: form.bild }, form.foto || undefined);
  $('coverWeg').hidden = !form.bild;
}
function coverZuruecksetzen() {
  form.bildGewaehlt = false; form.foto = null;
  $('coverTreffer').hidden = true; $('coverTreffer').innerHTML = ''; $('coverStand').textContent = '';
}
function coverWaehlen(bild, foto = null) {
  form.bild = bild; form.foto = foto; form.bildGewaehlt = true;
  formCoverZeichnen();
  bewegen($('formCover').firstElementChild, { transform: 'scale(.85)' }, { transform: 'none' }, 380, { easing: FEDER });
}
$('coverSuchen').onclick = async () => {
  const titel = $('titel').value.trim(), f = form, kategorie = form.art;
  if (!titel) { hinweis('Bitte zuerst einen Titel eingeben.', true); $('titel').focus(); return; }
  $('coverStand').textContent = 'Suche läuft …';
  $('coverSuchen').disabled = true;
  let text = '', treffer = [];
  let fehler;
  ({ treffer, fehler } = await coverSuche(kategorie, titel, true));
  if (!treffer.length) text = !fehler ? 'Nichts gefunden. Du kannst ein eigenes Bild nehmen.'
    : fehler.warten ? 'Der Dienst braucht eine Pause. Versuch es in einer Minute noch mal.' : 'Die Suche hat nicht geklappt. Bist du online?';
  $('coverSuchen').disabled = false;
  if (form !== f || $('titel').value.trim() !== titel || form.art !== kategorie) { if (form === f) $('coverStand').textContent = ''; return; }
  $('coverStand').textContent = text;
  $('coverTreffer').hidden = !treffer.length;
  $('coverTreffer').innerHTML = treffer.map(t => `<button type="button" data-url="${esc(t.url)}">${coverHtml({ art: kategorie }, t.url)}<small>${esc(t.namen[0])}${t.info ? `<br>${esc(t.info)}` : ''}</small></button>`).join('');
  $('coverTreffer').scrollLeft = 0;
};
$('coverTreffer').onclick = e => { const url = e.target.closest('button')?.dataset.url; if (url) { coverWaehlen(url); $('coverTreffer').hidden = true; } };
$('coverWeg').onclick = () => coverWaehlen('');
$('coverEigen').onclick = () => $('coverDatei').click();
$('coverDatei').onchange = async e => {
  const datei = e.target.files[0], f = form; e.target.value = '';
  if (!datei) return;
  try { const foto = await verkleinern(datei); if (form === f) { coverWaehlen('eigen', foto); $('coverStand').textContent = ''; } }
  catch { $('coverStand').textContent = 'Dieses Bild lässt sich nicht öffnen.'; }
};

async function bogenSpeichern(weiter) {
  vorschlaegeWeg();
  const titel = $('titel').value.trim();
  if (!titel) { hinweis('Bitte einen Titel eingeben.', true); $('titel').focus(); return; }
  const datum = form.wann === 'heute' ? heute() : form.wann === 'datum' ? $('datum').value : null;
  const j = datum ? +datum.slice(0, 4) : +$('nurJahr').value;
  if (form.wann === 'datum' && !datum || !Number.isInteger(j) || j < 1900 || j > 2100) {
    hinweis(form.wann === 'datum' ? 'Bitte ein gültiges Datum wählen.' : 'Bitte ein Jahr zwischen 1900 und 2100 eingeben.', true); return;
  }
  const werte = { art: form.art, titel, note: form.note, stern: !!form.stern, datum, jahr: j, notiz: $('notiz').value.trim(), geaendert: Date.now() };
  const id = form.id || neueId(), vorher = daten.eintraege.find(e => e.id === form.id);
  // Neuer Titel, neues Cover, außer es wurde selbst ausgesucht.
  werte.bild = form.bildGewaehlt ? form.bild
    : vorher && (vorher.bild === 'eigen' || vorher.titel === titel && vorher.art === form.art) ? vorher.bild : null;
  if (form.foto) {
    try { await bildMerken(id, form.foto); }
    catch { $('coverStand').textContent = 'Das Bild konnte nicht gespeichert werden.'; return; }
  }
  const ok = aendern(() => {
    const alt = daten.eintraege.find(e => e.id === form.id);
    if (alt) Object.assign(alt, werte, alt.note === werte.note ? {} : { note10: null }); else daten.eintraege.push({ id, ...werte, note10: null, erstellt: Date.now() });
  });
  if (!ok) return;
  if (weiter) {
    form.note = null; form.stern = false; form.bild = null; coverZuruecksetzen(); $('titel').value = ''; $('notiz').value = '';
    bogenZeichnen(); hinweis(`„${titel}“ gespeichert.`); $('bogen').scrollTop = 0; $('titel').focus({ preventScroll: true });
  } else {
    zu($('bogen'));
    melden(j === jahr ? 'Gespeichert.' : `Unter ${j} gespeichert.`);
  }
}

$('arten').onclick = e => { const a = e.target.dataset.art; if (a && a !== form.art) { form.art = a; bogenZeichnen(); const offen = !$('vorschlaege').hidden || document.activeElement === $('titel'); vorschlaege = []; if (offen) vorschlaegeSuchen(); } };
$('stern').innerHTML = `${STERN}<span>Sternchen</span>`;
$('stern').onclick = () => {
  form.stern = !form.stern; bogenZeichnen();
  if (form.stern) bewegen($('stern').firstElementChild, { transform: 'scale(.4) rotate(-72deg)' }, { transform: 'none' }, 480, { easing: FEDER });
};
$('noten').onclick = e => { const n = +e.target.dataset.note; if (n) { form.note = form.note === n ? null : n; bogenZeichnen(); if (form.note) bewegen(e.target, { transform: 'scale(.85)' }, { transform: 'none' }, 380, { easing: FEDER }); } };
$('wann').onclick = e => { const w = e.target.dataset.wann; if (w) { form.wann = w; bogenZeichnen(); } };
let vorschlagTimer, vorschlagNr = 0, vorschlaege = [];
function vorschlaegeWeg() { clearTimeout(vorschlagTimer); vorschlagNr++; vorschlaege = []; $('vorschlaege').hidden = true; $('vorschlaege').innerHTML = ''; }
function vorschlaegeZeigen(liste) {
  const da = new Set();
  vorschlaege = liste.filter(v => { const k = vereinfacht(v.titel); return k && !da.has(k) && da.add(k); }).slice(0, 5);
  $('vorschlaege').hidden = !vorschlaege.length;
  $('vorschlaege').innerHTML = vorschlaege.map((v, i) => `<li><button type="button" data-vorschlag="${i}"><strong>${esc(v.titel)}</strong>${v.info ? `<small>${esc(v.info)}</small>` : ''}</button></li>`).join('');
}
function vorschlaegeSuchen() {
  clearTimeout(vorschlagTimer);
  const nr = ++vorschlagNr, text = $('titel').value.trim(), kategorie = form.art;
  if (!vorschlaegeAn() || vereinfacht(text).length < 2) { vorschlaegeWeg(); return; }
  // Eigene Einträge sofort, das Übrige nach einer kurzen Tipppause.
  const t = vereinfacht(text);
  const eigene = daten.eintraege.filter(e => e.id !== form.id && e.art === kategorie && vereinfacht(e.titel).startsWith(t) && vereinfacht(e.titel) !== t)
    .sort((a, b) => b.jahr - a.jahr).slice(0, 2).map(e => ({ titel: e.titel, info: `Schon ${e.jahr} eingetragen` }));
  // Bis neue da sind, bleiben die alten stehen, soweit sie noch passen. So flackert nichts.
  vorschlaegeZeigen([...eigene, ...vorschlaege.filter(v => !/^Schon /.test(v.info) && vereinfacht(v.titel).includes(t))]);
  if (navigator.onLine === false) return;
  vorschlagTimer = setTimeout(async () => {
    const ergebnis = [[], []];
    const zeigen = () => { if (nr === vorschlagNr && form.art === kategorie) vorschlaegeZeigen([...eigene, ...ergebnis.flat()]); };
    await Promise.all([wikiVorschlaege, WEITERE_VORSCHLAEGE[kategorie] && ((_, x) => WEITERE_VORSCHLAEGE[kategorie](x))].map(async (quelle, i) => {
      if (!quelle) return;
      try { ergebnis[i] = await quelle(kategorie, text); } catch { return; } // Ohne Netz oder bei Überlastung tippt man eben selbst.
      if (ergebnis[i].length) zeigen();
    }));
    zeigen();
  }, 350);
}
async function vorschlagNehmen(v) {
  const f = form;
  $('titel').value = v.titel;
  vorschlaegeWeg(); doppeltPruefen();
  $('titel').blur();
  if (form.bildGewaehlt || form.bild || !coverAn()) return;
  // Der Vorschlag nennt das genaue Werk, also auch gleich dessen Cover nehmen.
  let url = v.cover;
  if (!url && v.englisch) {
    try { const s = (await wikiSeiten('en', [v.englisch], WIKI_BILD)).get(v.englisch); url = s?.thumbnail?.source.split('?')[0]; } catch {}
  }
  if (COVER_QUELLEN.test(url) && form === f && !f.bildGewaehlt && !f.bild && $('titel').value === v.titel) coverWaehlen(url);
}
$('vorschlaege').onclick = e => { const b = e.target.closest('[data-vorschlag]'); if (b) vorschlagNehmen(vorschlaege[b.dataset.vorschlag]); };
$('formular').addEventListener('click', e => { if (e.target.id !== 'titel' && !e.target.closest('#vorschlaege, #arten')) vorschlaegeWeg(); }, true);
$('titel').oninput = () => { doppeltPruefen(); vorschlaegeSuchen(); };
$('vorschlaegeAn').checked = vorschlaegeAn();
$('vorschlaegeAn').onchange = e => { try { localStorage.setItem(SCHLUESSEL + '-vorschlaege', e.target.checked ? 'an' : 'aus'); } catch {} };
$('formular').onsubmit = e => { e.preventDefault(); bogenSpeichern(false); };
$('naechster').onclick = () => bogenSpeichern(true);
$('loeschen').onclick = () => {
  const alt = daten.eintraege.find(e => e.id === form.id);
  zu($('bogen'));
  if (!alt) return;
  aendern(() => { daten.eintraege = daten.eintraege.filter(e => e.id !== alt.id); });
  melden(`„${alt.titel}“ gelöscht.`, () => aendern(() => { daten.eintraege.push(alt); }));
};

/* ---------- Viele auf einmal ---------- */

// Jede Kategorie hat ihre eigene Tabelle, gespeichert werden alle zusammen.
// Der Entwurf wird gemerkt, weil iOS Web-Apps im Hintergrund gern beendet.
const ENTWURF = SCHLUESSEL + '-entwurf';
const MIN_ZEILEN = 5;
let sammelArt = 'film';
const entwurf = Object.fromEntries(Object.keys(ARTEN).map(a => [a, []]));
try {
  const alt = JSON.parse(localStorage.getItem(ENTWURF)) || {};
  for (const a in entwurf) if (Array.isArray(alt[a])) entwurf[a] = alt[a].map(z => ({ titel: String(z?.titel ?? ''), note: alt.skala === SKALA ? gueltigeNote(z?.note) : umrechnen(z?.note) }));
} catch {}

const gefuellt = a => entwurf[a].filter(z => z.titel.trim());
function entwurfMerken() {
  const voll = Object.values(entwurf).flat().some(z => z.titel.trim() || z.note);
  try { voll ? localStorage.setItem(ENTWURF, JSON.stringify({ skala: SKALA, ...entwurf })) : localStorage.removeItem(ENTWURF); } catch {}
}

const zeileHtml = (z, i) => `<div class="tabellenzeile"><input data-feld="titel" value="${esc(z.titel)}" aria-label="Titel ${i + 1}" autocomplete="off" autocapitalize="sentences" maxlength="200" enterkeyhint="next"><select data-feld="note" aria-label="Bewertung ${i + 1}"><option value="">–</option>${STUFEN.map(n => `<option value="${n}"${z.note === n ? ' selected' : ''}>${notenText(n)}</option>`).join('')}</select></div>`;

// Unten bleibt immer eine leere Zeile frei. Vorhandene Felder werden dabei nicht neu gebaut.
function zeilenAuffuellen() {
  const t = entwurf[sammelArt];
  while (t.length < MIN_ZEILEN || t.at(-1).titel.trim() || t.at(-1).note) t.push({ titel: '', note: null });
  for (let i = $('zeilen').children.length; i < t.length; i++) $('zeilen').insertAdjacentHTML('beforeend', zeileHtml(t[i], i));
}
function tabelleZeichnen() { $('zeilen').innerHTML = ''; zeilenAuffuellen(); sammelStand(); }
function sammelStand() {
  $('sammelArten').innerHTML = artKnoepfe(sammelArt);
  for (const b of $('sammelArten').children) { const n = gefuellt(b.dataset.art).length; if (n) b.textContent += ` (${n})`; }
  const n = Object.keys(ARTEN).reduce((s, a) => s + gefuellt(a).length, 0);
  $('sammelStand').textContent = ''; $('sammelStand').classList.remove('fehler');
  $('sammelSpeichern').textContent = n ? `${n} speichern` : 'Speichern';
  $('sammelSpeichern').disabled = !n;
}
function sammelOeffnen() {
  if (art !== 'alle') sammelArt = art;
  $('sammelTitel').textContent = `Nachtragen für ${jahr}`;
  tabelleZeichnen();
  auf($('sammelbogen'));
}
const zeilenNr = el => [...$('zeilen').children].indexOf(el.closest('.tabellenzeile'));
$('sammelArten').onclick = e => { const a = e.target.dataset.art; if (a) { sammelArt = a; tabelleZeichnen(); } };
$('zeilen').oninput = e => {
  const z = entwurf[sammelArt][zeilenNr(e.target)];
  if (e.target.dataset.feld === 'note') z.note = +e.target.value || null; else z.titel = e.target.value;
  zeilenAuffuellen(); sammelStand(); entwurfMerken();
};
// Enter springt in die nächste Zeile, statt das Formular abzuschicken.
$('zeilen').onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing || e.target.dataset.feld !== 'titel') return;
  e.preventDefault();
  $('zeilen').children[zeilenNr(e.target) + 1]?.querySelector('input').focus();
};
// Eine eingefügte mehrzeilige Liste verteilt sich auf die Zeilen.
$('zeilen').onpaste = e => {
  const zeilen = (e.clipboardData?.getData('text') || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (e.target.dataset.feld !== 'titel' || zeilen.length < 2) return;
  e.preventDefault();
  const t = entwurf[sammelArt], i = zeilenNr(e.target);
  const neu = zeilen.map(s => { const m = s.match(/^(.*\S)\s*[;|\t]\s*([1-4][.,]5|[1-5])$/); return { titel: (m ? m[1] : s).slice(0, 200), note: m ? +m[2].replace(',', '.') : null }; });
  const leerAb = t[i].titel.trim() ? i + 1 : i;
  t.splice(leerAb, leerAb === i ? 1 : 0, ...neu);
  tabelleZeichnen(); entwurfMerken();
};
$('sammelnOeffnen').onclick = sammelOeffnen;
$('coverAuto').onchange = e => { try { localStorage.setItem(SCHLUESSEL + '-cover', e.target.checked ? 'an' : 'aus'); } catch {} coverNachholen(); };
$('sammelformular').onsubmit = e => {
  e.preventDefault();
  for (const a in entwurf) {
    const i = entwurf[a].findIndex(z => z.note && !z.titel.trim());
    if (i < 0) continue;
    sammelArt = a; tabelleZeichnen();
    $('sammelStand').textContent = `In Zeile ${i + 1} fehlt der Titel.`; $('sammelStand').classList.add('fehler');
    $('zeilen').children[i].querySelector('input').focus();
    return;
  }
  const t = Date.now();
  const neu = Object.keys(ARTEN).flatMap(a => gefuellt(a).map(z => ({ id: neueId(), art: a, titel: z.titel.trim(), note: z.note, note10: null, stern: false, bild: null, datum: null, jahr, notiz: '', geaendert: t })))
    .map((x, i) => ({ ...x, erstellt: t + i }));
  if (!neu.length) return;
  if (!aendern(() => { daten.eintraege.push(...neu); ansicht = 'liste'; if (art !== 'alle' && neu.some(x => x.art !== art)) art = 'alle'; }, neu.length)) return;
  for (const a in entwurf) entwurf[a] = [];
  entwurfMerken();
  zu($('sammelbogen'));
  const ids = new Set(neu.map(x => x.id));
  melden(`${anzahl(neu.length, 'Eintrag', 'Einträge')} gespeichert.`, () => aendern(() => { daten.eintraege = daten.eintraege.filter(x => !ids.has(x.id)); }));
};

/* ---------- Backup ---------- */

async function sichern() {
  const bilder = Object.fromEntries(daten.eintraege.filter(e => e.bild === 'eigen' && eigeneBilder.has(e.id)).map(e => [e.id, eigeneBilder.get(e.id)]));
  const inhalt = JSON.stringify({ app: 'jahrestracker', version: 3, skala: SKALA, eintraege: daten.eintraege, raenge: daten.raenge, bilder }, null, 1);
  const datei = new File([inhalt], `jahrestracker-${heute()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); }
    catch (f) { if (f.name === 'AbortError') return; herunterladen(datei); }
  } else herunterladen(datei);
  daten.backupAm = Date.now(); daten.seitBackup = 0;
  schreiben(); zeichnen(); melden('Backup erstellt.');
}
function herunterladen(datei) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(datei); a.download = datei.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

let geladen = null, geladeneBilder = {}, nurErgaenzen = false;
$('sichern').onclick = sichern;
$('laden').onclick = () => $('datei').click();
$('datei').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const roh = JSON.parse(await f.text()); geladen = pruefen(roh); geladeneBilder = roh?.bilder || {}; nurErgaenzen = roh?.nurErgaenzen === true; } catch { geladen = null; }
  if (!geladen) { melden('Diese Datei ist kein Backup dieser App.'); return; }
  const n = daten.eintraege.length;
  $('ladeTitel').textContent = nurErgaenzen ? 'Listen hinzufügen' : 'Backup laden';
  $('ladeMischen').textContent = nurErgaenzen ? 'Hinzufügen' : 'Zusammenführen';
  if (nurErgaenzen) {
    const neu = ergaenzen().eintraege.length - n, doppelt = geladen.eintraege.length - neu;
    $('ladeText').textContent = `Die Datei bringt ${anzahl(neu, 'neuen Eintrag', 'neue Einträge')} mit. Deine ${n} vorhandenen bleiben unverändert.${doppelt ? ` ${doppelt} aus der Datei hast du schon.` : ''}`;
    $('ladeMischen').disabled = !neu;
  } else {
    $('ladeMischen').disabled = false;
    $('ladeText').textContent = `Das Backup enthält ${anzahl(geladen.eintraege.length, 'Eintrag', 'Einträge')}, auf diesem Gerät ${n === 1 ? 'ist' : 'sind'} ${n}. Zusammenführen behält beides, bei Unterschieden gilt die neuere Fassung.`;
  }
  $('ladeErsetzen').hidden = !n || nurErgaenzen;
  auf($('ladebogen'));
};
// Fügt nur hinzu: Was es im selben Jahr schon gibt, bleibt, ebenso vorhandene eigene Listen.
function ergaenzen() {
  const marke = e => `${e.jahr}|${e.art}|${vereinfacht(e.titel)}`;
  const da = new Map(daten.eintraege.map(e => [marke(e), e.id])), ids = new Set(daten.eintraege.map(e => e.id));
  const neu = [], zuId = new Map();
  for (const e of geladen.eintraege) {
    const id = ids.has(e.id) ? e.id : da.get(marke(e));
    zuId.set(e.id, id || e.id);
    if (!id) neu.push(e);
  }
  const raenge = { ...daten.raenge };
  for (const [k, r] of Object.entries(geladen.raenge)) if (!raenge[k]) raenge[k] = { ...r, ids: r.ids.map(i => zuId.get(i) || i) };
  return { ...daten, eintraege: [...daten.eintraege, ...neu], raenge, seitBackup: daten.seitBackup + neu.length };
}
async function uebernehmen(neu) {
  const alt = daten, alteBilder = new Map(eigeneBilder);
  for (const e of neu.eintraege) {
    const bild = geladeneBilder[e.id];
    if (e.bild !== 'eigen' || !geladen.eintraege.includes(e)) continue;
    if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(bild)) await bildMerken(e.id, bild).catch(() => {});
  }
  daten = neu; zu($('ladebogen')); 
  if (!schreiben()) { daten = alt; zeichnen(); return; }
  zeichnen();
  coverNachholen();
  melden(nurErgaenzen ? 'Listen hinzugefügt.' : 'Backup geladen.', async () => {
    for (const [id, bild] of alteBilder) if (eigeneBilder.get(id) !== bild) await bildMerken(id, bild).catch(() => {});
    daten = alt; schreiben(); zeichnen();
  });
}
$('ladeErsetzen').onclick = () => uebernehmen({ ...geladen, backupAm: Date.now(), seitBackup: 0 });
$('ladeMischen').onclick = () => {
  if (nurErgaenzen) { uebernehmen(ergaenzen()); return; }
  const m = new Map(daten.eintraege.map(e => [e.id, e]));
  for (const e of geladen.eintraege) if (!m.has(e.id) || m.get(e.id).geaendert < e.geaendert) m.set(e.id, e);
  const raenge = { ...daten.raenge };
  for (const [k, r] of Object.entries(geladen.raenge)) if (!raenge[k] || raenge[k].stand < r.stand) raenge[k] = r;
  uebernehmen({ ...daten, eintraege: [...m.values()], raenge, seitBackup: daten.seitBackup + 1 });
};

/* ---------- Bedienung ---------- */

$('podest').innerHTML = Object.entries(ARTEN).map(([k, a]) => `<button class="${k}" data-art="${k}"><b></b><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><span>${a.viele}</span></button>`).join('');
$('podest').onclick = e => { const a = e.target.closest('button')?.dataset.art; if (a) { art = art === a ? 'alle' : a; zeichnen(); } };
$('alle').onclick = () => { art = 'alle'; zeichnen(); };
const zuJahr = j => { jahr = j; zeichnen(); };
$('jahrZurueck').onclick = () => zuJahr(jahr - 1);
$('jahrVor').onclick = () => zuJahr(jahr + 1);
$('neu').onclick = () => bogenOeffnen(null);
document.querySelectorAll('[data-ansicht]').forEach(b => b.onclick = () => { ansicht = b.dataset.ansicht; zeichnen(); scrollTo(0, 0); });
document.querySelectorAll('[data-rang]').forEach(b => b.onclick = () => { rang = b.dataset.rang; zeichnen(); });
$('statistikJahr').onchange = e => { statistikJahr = +e.target.value || null; zeichneStatistik(); };
document.querySelectorAll('[data-zu]').forEach(b => b.onclick = () => zu(b.closest('dialog')));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('cancel', e => { e.preventDefault(); zu(d); }));
// Ohne diesen Zuhörer zeigt iOS den gedrückten Zustand (:active) nicht an.
document.addEventListener('touchstart', () => {}, { passive: true });
$('suche').oninput = zeichneListe;
$('sortierung').onchange = zeichneListe;
$('liste').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.id) bogenOeffnen(daten.eintraege.find(x => x.id === b.dataset.id));
  else if (b.dataset.jahr) zuJahr(+b.dataset.jahr);
  else sammelOeffnen();
};
document.querySelectorAll('[data-modus]').forEach(b => b.onclick = () => { modus = b.dataset.modus; zeichnen(); });
$('ausBewertung').onclick = () => rangSetzen(nachBewertung().map(e => e.id));
$('leerAnfangen').onclick = () => rangSetzen([]);
$('rangWeg').onclick = () => {
  const zurueck = rangZurueck();
  aendern(() => { delete daten.raenge[rangKey()]; });
  melden('Deine Liste ist gelöscht.', zurueck);
};
$('kandidaten').onclick = e => { const id = e.target.closest('button')?.dataset.dazu; if (id) rangSetzen([...rangliste().map(x => x.id), id]); };
$('rangTeilen').onclick = async () => {
  const text = [rangName(), ...rangliste().map((e, i) => `${i + 1}. ${e.titel}${e.stern ? ' ★' : ''}${e.note ? ` (${notenText(e.note)}/${SKALA})` : ''}`)].join('\n');
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); melden('Liste kopiert.'); }
  } catch (f) { if (f.name !== 'AbortError') melden('Teilen hat nicht geklappt.'); }
};

// Reihenfolge ändern: am Griff ziehen oder Pfeiltasten.
const ol = $('rangliste');
const idsAusDom = () => [...ol.children].map(l => l.dataset.id);
ol.onclick = e => {
  if (!('weg' in e.target.dataset)) return;
  const id = e.target.closest('li').dataset.id, zurueck = rangZurueck();
  rangSetzen(idsAusDom().filter(x => x !== id));
  melden('Aus der Liste entfernt.', zurueck);
};
ol.addEventListener('pointerdown', e => {
  if (!e.target.classList.contains('griff')) return;
  e.preventDefault();
  const li = e.target.closest('li'), vorher = idsAusDom().join();
  // Lage im Layout, unabhängig von laufenden Bewegungen.
  const oben = l => ol.getBoundingClientRect().top + l.offsetTop - ol.offsetTop;
  const griff = e.clientY - oben(li);
  const folgen = y => { li.style.transform = `translateY(${y - griff - oben(li)}px) scale(1.02)`; };
  li.classList.add('zieht');
  // Am Fenster lauschen: Beim Umhängen im DOM ginge ein Pointer-Capture verloren.
  const ziehen = ev => {
    const y = ev.clientY;
    const ziel = [...ol.children].find(l => l !== li && y > oben(l) && y < oben(l) + l.offsetHeight);
    if (ziel) {
      const runter = li.compareDocumentPosition(ziel) & Node.DOCUMENT_POSITION_FOLLOWING, mitte = oben(ziel) + ziel.offsetHeight / 2;
      if (runter ? y > mitte : y < mitte) {
        const andere = [...ol.children].filter(l => l !== li), alt = andere.map(l => l.getBoundingClientRect().top);
        ziel[runter ? 'after' : 'before'](li);
        andere.forEach((l, i) => { const d = alt[i] - oben(l); if (Math.abs(d) > 1) bewegen(l, { transform: `translateY(${d}px)` }, { transform: 'none' }, 220); });
        [...ol.children].forEach((l, i) => { l.querySelector('.platz').textContent = i + 1; });
      }
    }
    if (y < 90) scrollBy(0, -10); else if (y > innerHeight - 130) scrollBy(0, 10);
    folgen(y);
  };
  const ende = () => {
    removeEventListener('pointermove', ziehen); removeEventListener('pointerup', ende); removeEventListener('pointercancel', ende);
    // Neu zeichnen gleitet von der Stelle unter dem Finger an den Platz.
    if (idsAusDom().join() !== vorher) rangSetzen(idsAusDom()); else zeichneRang();
  };
  addEventListener('pointermove', ziehen); addEventListener('pointerup', ende); addEventListener('pointercancel', ende);
});
ol.addEventListener('keydown', e => {
  if (!e.target.classList.contains('griff') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const ids = idsAusDom(), i = ids.indexOf(e.target.closest('li').dataset.id), z = i + (e.key === 'ArrowUp' ? -1 : 1);
  if (z < 0 || z >= ids.length) return;
  [ids[i], ids[z]] = [ids[z], ids[i]];
  rangSetzen(ids);
  ol.children[z].querySelector('.griff').focus();
});

// Zweites Fenster hat gespeichert: Stand übernehmen statt überschreiben.
addEventListener('storage', e => { if (e.key === SCHLUESSEL) { daten = lesen(); zeichnen(); } });

zeichnen();
if (daten.eintraege.length) schreiben(); // hält eine Umrechnung sofort fest
$('version').textContent = `Version ${VERSION}`;
// Nach einem Update einmal Bescheid geben, beim allerersten Start nicht.
try {
  const k = SCHLUESSEL + '-version', alt = localStorage.getItem(k);
  if (alt !== String(VERSION)) {
    localStorage.setItem(k, VERSION);
    if (alt || daten.eintraege.length) melden(`Neue Version ${VERSION} ist da.${+alt < 10 && daten.eintraege.some(e => e.note10) ? ' Bewertungen gehen jetzt von 1 bis 5.' : ''}`);
  }
} catch {}
coverNeuPruefen();
bilderLaden().catch(() => {}).then(coverNachholen);
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) {
  // Neue Fassung sofort zeigen, bei offener Eingabe erst nach dem Schließen.
  const vorher = navigator.serviceWorker.controller;
  let laedt = false;
  const neuLaden = () => { if (!laedt && !document.querySelector('dialog[open]')) { laedt = true; location.reload(); } };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!vorher) return;
    document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => setTimeout(neuLaden, 300)));
    neuLaden();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    // Vom Home-Bildschirm aus wird die App oft nur fortgesetzt statt neu geladen.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
}
