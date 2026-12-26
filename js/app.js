'use strict';
{
const VERSION = 10; // immer zusammen mit CACHE in sw.js erhöhen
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
  zeichneNeu();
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

function auf(d) {
  d.schliesst?.cancel();
  d.classList.remove('geht');
  d.showModal();
  bewegen(d, { transform: 'translateY(100%)' }, { transform: 'none' }, 380);
}
function zu(d) {
  if (!d.open || d.classList.contains('geht')) return;
  const a = bewegen(d, { transform: 'none' }, { transform: 'translateY(100%)' }, 220, { easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  if (!a) { d.close(); return; }
  d.classList.add('geht');
  d.schliesst = a;
  a.onfinish = () => { d.close(); d.classList.remove('geht'); a.cancel(); };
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
      note: alteSkala ? umrechnen(e.note) : gueltig(e.note, SKALA),
      note10: gueltig(alteSkala ? e.note : e.note10, 10), // ursprüngliche Bewertung vor der Umrechnung
      notiz: typeof e.notiz === 'string' ? e.notiz : '',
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
const noteHtml = e => e.note ? `<span class="note">${e.note}</span>` : '<span class="note offen">offen</span>';

const REITER = ['liste', 'top', 'flop', 'daten'];
let zuletzt = null, still = true; // still: Der ganze Bereich gleitet schon, Zeilen bewegen sich nicht extra

function zeichnen() {
  const reiter = REITER.indexOf(ansicht === 'rang' ? rang : ansicht);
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
  for (const v of ['liste', 'rang', 'daten']) $('ansicht-' + v).hidden = v !== ansicht;
  $('kopf').hidden = ansicht === 'daten';
  document.querySelectorAll('[data-ansicht]').forEach(b => b.dataset.ansicht === ansicht && (b.dataset.rang || rang) === rang ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  strichSetzen();
  $('punkt').hidden = !backupFaellig();
  ({ liste: zeichneListe, rang: zeichneRang, daten: zeichneDaten })[ansicht]();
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
  const titel = (a, b) => a.titel.localeCompare(b.titel, 'de');
  treffer.sort({
    datum: (a, b) => (b.datum || '').localeCompare(a.datum || '') || b.erstellt - a.erstellt,
    gut: (a, b) => (b.note || 0) - (a.note || 0) || titel(a, b),
    schlecht: (a, b) => (a.note || 11) - (b.note || 11) || titel(a, b),
    titel, offen: titel,
  }[s]);
  document.querySelector('.werkzeug').hidden = !alle.length;
  if (treffer.length) {
    $('liste').innerHTML = treffer.map(e => `<li><button class="zeile" data-id="${esc(e.id)}"><i class="${e.art}"></i><span><strong>${esc(e.titel)}</strong><small>${esc(zusatz(e))}</small></span>${noteHtml(e)}</button></li>`).join('');
    return;
  }
  const was = art === 'alle' ? 'Einträge' : ARTEN[art].viele;
  const vorjahr = Math.max(...daten.eintraege.map(e => e.jahr).filter(j => j < jahr));
  $('liste').innerHTML = alle.length
    ? `<li class="leer">${s === 'offen' && !q ? 'Alles bewertet.' : 'Nichts gefunden.'}</li>`
    : `<li class="leer"><h2>Noch keine ${was} für ${jahr}</h2><p>Tippe unten auf +, um den ersten Eintrag anzulegen.</p><div class="knoepfe"><button data-sammeln>Mehrere nachtragen</button>${vorjahr > 0 ? `<button data-jahr="${vorjahr}">${vorjahr} ansehen</button>` : ''}</div></li>`;
}

function zeichneRang() {
  const eigen = zeigtEigene(), da = eigeneGibtEs(), liste = rangliste(), alle = imJahr();
  const bewertet = alle.filter(e => e.note).length, k = rang === 'top' ? 'Top 10' : 'Flop 10';
  markieren($('modus'), b => (b.dataset.modus === 'eigen') === eigen);
  $('rangTitel').textContent = rangName();
  const neue = da ? alle.filter(e => e.erstellt > daten.raenge[rangKey()].stand).length : 0;
  $('rangHinweis').textContent =
    !alle.length ? 'Sobald du Einträge anlegst, kannst du hier deine Liste bauen.'
    : eigen ? (!da ? `Hier legst du deine ${k} selbst fest, unabhängig von der Bewertung.`
      : 'Zieh am Griff ≡, um die Reihenfolge zu ändern.' + (neue ? ` Seit der letzten Änderung ${neue === 1 ? 'kam 1 Eintrag' : `kamen ${neue} Einträge`} dazu.` : ''))
    : !bewertet ? 'Sobald du Einträge bewertest, entsteht hier eine Liste.'
    : (bewertet < 2 * PLAETZE ? `Ab ${2 * PLAETZE} bewerteten Einträgen sind Top und Flop voll, bisher sind es ${bewertet}. ` : '') + 'Bei gleicher Bewertung gilt das Alphabet.';
  gleiten($('rangliste'), () => { $('rangliste').innerHTML = liste.map((e, i) => `<li data-id="${esc(e.id)}"><span class="platz ${e.art}">${i + 1}</span><span><strong>${esc(e.titel)}</strong><small>${esc(zusatz(e))}</small></span>${noteHtml(e)}${eigen ? `<span class="aktion"><button data-weg aria-label="${esc(e.titel)} entfernen">×</button><button class="griff" aria-label="${esc(e.titel)} verschieben, Pfeiltasten hoch und runter">≡</button></span>` : ''}</li>`).join(''); }, still);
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
    : rest.map(e => `<li><button class="zeile" data-dazu="${esc(e.id)}"><i class="${e.art}"></i><span><strong>${esc(e.titel)}</strong><small>${esc(zusatz(e))}</small></span>${noteHtml(e)}</button></li>`).join('') || '<li class="leer">Keine weiteren Einträge.</li>'; }, still);
}

const rangName = () => `${rang === 'top' ? 'Top' : 'Flop'} 10 ${art === 'alle' ? 'gesamt' : ARTEN[art].viele} ${jahr}`;
const backupFaellig = () => daten.seitBackup >= 10 || (daten.seitBackup > 0 && daten.backupAm && Date.now() - daten.backupAm > 30 * 864e5);

function zeichneDaten() {
  const n = daten.eintraege.length;
  $('backupStand').textContent = !n ? 'Noch keine Einträge.' :
    `${anzahl(n, 'Eintrag', 'Einträge')}. ` + (daten.backupAm
      ? `Letztes Backup am ${new Date(daten.backupAm).toLocaleDateString('de-DE')}, seitdem ${anzahl(daten.seitBackup, 'Änderung', 'Änderungen')}.`
      : 'Noch kein Backup gemacht.');
  $('sichern').disabled = !n;
  $('installHinweis').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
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

function bogenOeffnen(e) {
  form = e ? { id: e.id, art: e.art, note: e.note, wann: e.datum ? 'datum' : 'jahr' }
    : { id: null, art: art === 'alle' ? 'film' : art, note: null, wann: jahr === jetztJahr() ? 'heute' : 'jahr' };
  $('titel').value = e?.titel || '';
  $('notiz').value = e?.notiz || '';
  $('datum').value = e?.datum || (jahr === jetztJahr() ? heute() : `${jahr}-12-31`);
  $('nurJahr').value = e?.jahr || jahr;
  $('bogenTitel').textContent = e ? 'Eintrag ändern' : 'Neuer Eintrag';
  $('naechster').hidden = !!e; $('loeschen').hidden = !e;
  $('noten').innerHTML = Array.from({ length: SKALA }, (_, i) => `<button type="button" data-note="${i + 1}">${i + 1}</button>`).join('');
  bogenZeichnen();
  auf($('bogen'));
  if (!e) $('titel').focus();
}

function bogenZeichnen() {
  $('arten').innerHTML = artKnoepfe(form.art);
  $('wannLabel').textContent = ARTEN[form.art].wann;
  $('noten').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.note === form.note));
  markieren($('wann'), b => b.dataset.wann === form.wann);
  $('datum').hidden = form.wann !== 'datum';
  $('nurJahr').hidden = form.wann !== 'jahr';
  doppeltPruefen();
}

function hinweis(text, fehler) {
  $('titelHinweis').textContent = text;
  $('titelHinweis').classList.toggle('fehler', !!fehler);
}

const gleich = (a, b) => a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de');
function doppeltPruefen() {
  const d = daten.eintraege.find(e => e.id !== form.id && e.art === form.art && gleich(e.titel, $('titel').value));
  hinweis(d ? `Schon ${d.jahr} eingetragen${d.note ? ` mit ${d.note}` : ''}.` : '');
}

function bogenSpeichern(weiter) {
  const titel = $('titel').value.trim();
  if (!titel) { hinweis('Bitte einen Titel eingeben.', true); $('titel').focus(); return; }
  const datum = form.wann === 'heute' ? heute() : form.wann === 'datum' ? $('datum').value : null;
  const j = datum ? +datum.slice(0, 4) : +$('nurJahr').value;
  if (form.wann === 'datum' && !datum || !Number.isInteger(j) || j < 1900 || j > 2100) {
    hinweis(form.wann === 'datum' ? 'Bitte ein gültiges Datum wählen.' : 'Bitte ein Jahr zwischen 1900 und 2100 eingeben.', true); return;
  }
  const werte = { art: form.art, titel, note: form.note, datum, jahr: j, notiz: $('notiz').value.trim(), geaendert: Date.now() };
  const ok = aendern(() => {
    const alt = daten.eintraege.find(e => e.id === form.id);
    if (alt) Object.assign(alt, werte, alt.note === werte.note ? {} : { note10: null }); else daten.eintraege.push({ id: neueId(), ...werte, note10: null, erstellt: Date.now() });
  });
  if (!ok) return;
  if (weiter) {
    form.note = null; $('titel').value = ''; $('notiz').value = '';
    bogenZeichnen(); hinweis(`„${titel}“ gespeichert.`); $('titel').focus();
  } else {
    zu($('bogen'));
    melden(j === jahr ? 'Gespeichert.' : `Unter ${j} gespeichert.`);
  }
}

$('arten').onclick = e => { const a = e.target.dataset.art; if (a) { form.art = a; bogenZeichnen(); } };
$('noten').onclick = e => { const n = +e.target.dataset.note; if (n) { form.note = form.note === n ? null : n; bogenZeichnen(); if (form.note) bewegen(e.target, { transform: 'scale(.85)' }, { transform: 'none' }, 380, { easing: FEDER }); } };
$('wann').onclick = e => { const w = e.target.dataset.wann; if (w) { form.wann = w; bogenZeichnen(); } };
$('titel').oninput = doppeltPruefen;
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
  for (const a in entwurf) if (Array.isArray(alt[a])) entwurf[a] = alt[a].map(z => ({ titel: String(z?.titel ?? ''), note: alt.skala === SKALA ? gueltig(z?.note, SKALA) : umrechnen(z?.note) }));
} catch {}

const gefuellt = a => entwurf[a].filter(z => z.titel.trim());
function entwurfMerken() {
  const voll = Object.values(entwurf).flat().some(z => z.titel.trim() || z.note);
  try { voll ? localStorage.setItem(ENTWURF, JSON.stringify({ skala: SKALA, ...entwurf })) : localStorage.removeItem(ENTWURF); } catch {}
}

const zeileHtml = (z, i) => `<div class="tabellenzeile"><input data-feld="titel" value="${esc(z.titel)}" aria-label="Titel ${i + 1}" autocomplete="off" autocapitalize="sentences" maxlength="200" enterkeyhint="next"><select data-feld="note" aria-label="Bewertung ${i + 1}"><option value="">–</option>${Array.from({ length: SKALA }, (_, n) => `<option${z.note === n + 1 ? ' selected' : ''}>${n + 1}</option>`).join('')}</select></div>`;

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
  const neu = zeilen.map(s => { const m = s.match(/^(.*\S)\s*[;|\t]\s*([1-5])$/); return { titel: (m ? m[1] : s).slice(0, 200), note: m ? +m[2] : null }; });
  const leerAb = t[i].titel.trim() ? i + 1 : i;
  t.splice(leerAb, leerAb === i ? 1 : 0, ...neu);
  tabelleZeichnen(); entwurfMerken();
};
$('sammelnOeffnen').onclick = sammelOeffnen;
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
  const neu = Object.keys(ARTEN).flatMap(a => gefuellt(a).map(z => ({ id: neueId(), art: a, titel: z.titel.trim(), note: z.note, note10: null, datum: null, jahr, notiz: '', geaendert: t })))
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
  const inhalt = JSON.stringify({ app: 'jahrestracker', version: 2, skala: SKALA, eintraege: daten.eintraege, raenge: daten.raenge }, null, 1);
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

let geladen = null;
$('sichern').onclick = sichern;
$('laden').onclick = () => $('datei').click();
$('datei').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { geladen = pruefen(JSON.parse(await f.text())); } catch { geladen = null; }
  if (!geladen) { melden('Diese Datei ist kein Backup dieser App.'); return; }
  const n = daten.eintraege.length;
  $('ladeText').textContent = `Das Backup enthält ${anzahl(geladen.eintraege.length, 'Eintrag', 'Einträge')}, auf diesem Gerät ${n === 1 ? 'ist' : 'sind'} ${n}. Zusammenführen behält beides, bei Unterschieden gilt die neuere Fassung.`;
  $('ladeErsetzen').hidden = !n;
  auf($('ladebogen'));
};
function uebernehmen(neu) {
  const alt = daten;
  daten = neu; zu($('ladebogen')); 
  if (!schreiben()) { daten = alt; zeichnen(); return; }
  zeichnen();
  melden('Backup geladen.', () => { daten = alt; schreiben(); zeichnen(); });
}
$('ladeErsetzen').onclick = () => uebernehmen({ ...geladen, backupAm: Date.now(), seitBackup: 0 });
$('ladeMischen').onclick = () => {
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
document.querySelectorAll('[data-ansicht]').forEach(b => b.onclick = () => { ansicht = b.dataset.ansicht; rang = b.dataset.rang || rang; zeichnen(); scrollTo(0, 0); });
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
  const text = [rangName(), ...rangliste().map((e, i) => `${i + 1}. ${e.titel}${e.note ? ` (${e.note}/${SKALA})` : ''}`)].join('\n');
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
