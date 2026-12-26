'use strict';
{
const VERSION = 7; // immer zusammen mit CACHE in sw.js erhöhen
const SCHLUESSEL = 'jahrestracker';
const ARTEN = {
  film: { name: 'Film', viele: 'Filme', wann: 'Gesehen' },
  serie: { name: 'Serie', viele: 'Serien', wann: 'Gesehen' },
  spiel: { name: 'Spiel', viele: 'Spiele', wann: 'Gespielt' },
  buch: { name: 'Buch', viele: 'Bücher', wann: 'Gelesen' },
};
const PLAETZE = 10;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const heute = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
const jetztJahr = () => new Date().getFullYear();
const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const anzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/* ---------- Daten ---------- */

const leer = () => ({ eintraege: [], raenge: {}, backupAm: null, seitBackup: 0 });

// Prüft Daten aus Speicher oder Backup und übernimmt nur gültige Felder.
function pruefen(roh) {
  if (!roh || !Array.isArray(roh.eintraege)) return null;
  const gesehen = new Set();
  const eintraege = roh.eintraege.flatMap(e => {
    if (!e || !Object.hasOwn(ARTEN, e.art) || typeof e.titel !== 'string' || !e.titel.trim() || !Number.isInteger(e.jahr)) return [];
    const id = typeof e.id === 'string' && e.id && !gesehen.has(e.id) ? e.id : neueId();
    gesehen.add(id);
    return [{
      id, art: e.art, titel: e.titel.trim(), jahr: e.jahr,
      datum: /^\d{4}-\d\d-\d\d$/.test(e.datum) ? e.datum : null,
      note: Number.isInteger(e.note) && e.note >= 1 && e.note <= 10 ? e.note : null,
      notiz: typeof e.notiz === 'string' ? e.notiz : '',
      erstellt: Number(e.erstellt) || 0, geaendert: Number(e.geaendert) || 0,
    }];
  });
  const raenge = {};
  for (const [k, r] of Object.entries(roh.raenge || {})) {
    if (/^\d+\|(alle|film|serie|spiel|buch)\|(top|flop)$/.test(k) && Array.isArray(r?.ids))
      raenge[k] = { ids: r.ids.filter(i => typeof i === 'string').slice(0, PLAETZE), stand: Number(r.stand) || 0 };
  }
  return { eintraege, raenge, backupAm: Number(roh.backupAm) || null, seitBackup: Number(roh.seitBackup) || 0 };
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

function zeichnen() {
  $('jahr').textContent = jahr;
  $('jahrVor').disabled = jahr >= jetztJahr();
  const mengen = Object.keys(ARTEN).map(a => imJahr(jahr, a).length), max = Math.max(...mengen, 1);
  $('alle').textContent = `Alle ${mengen.reduce((a, b) => a + b)}`;
  $('alle').setAttribute('aria-pressed', art === 'alle');
  Object.keys(ARTEN).forEach((a, i) => {
    const b = $('podest').children[i];
    b.style.height = 88 + 78 * mengen[i] / max + 'px';
    b.classList.toggle('blass', art !== 'alle' && art !== a);
    b.setAttribute('aria-pressed', art === a);
    b.querySelector('b').textContent = mengen[i];
  });
  for (const v of ['liste', 'rang', 'daten']) $('ansicht-' + v).hidden = v !== ansicht;
  $('kopf').hidden = ansicht === 'daten';
  document.querySelectorAll('[data-ansicht]').forEach(b => b.dataset.ansicht === ansicht && (b.dataset.rang || rang) === rang ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('punkt').hidden = !backupFaellig();
  ({ liste: zeichneListe, rang: zeichneRang, daten: zeichneDaten })[ansicht]();
}

function zeichneListe() {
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
  document.querySelectorAll('[data-modus]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.modus === 'eigen') === eigen));
  $('rangTitel').textContent = rangName();
  const neue = da ? alle.filter(e => e.erstellt > daten.raenge[rangKey()].stand).length : 0;
  $('rangHinweis').textContent =
    !alle.length ? 'Sobald du Einträge anlegst, kannst du hier deine Liste bauen.'
    : eigen ? (!da ? `Hier legst du deine ${k} selbst fest, unabhängig von der Bewertung.`
      : 'Zieh am Griff ≡, um die Reihenfolge zu ändern.' + (neue ? ` Seit der letzten Änderung ${neue === 1 ? 'kam 1 Eintrag' : `kamen ${neue} Einträge`} dazu.` : ''))
    : !bewertet ? 'Sobald du Einträge bewertest, entsteht hier eine Liste.'
    : (bewertet < 2 * PLAETZE ? `Ab ${2 * PLAETZE} bewerteten Einträgen sind Top und Flop voll, bisher sind es ${bewertet}. ` : '') + 'Bei gleicher Bewertung gilt das Alphabet.';
  $('rangliste').innerHTML = liste.map((e, i) => `<li data-id="${esc(e.id)}"><span class="platz ${e.art}">${i + 1}</span><span><strong>${esc(e.titel)}</strong><small>${esc(zusatz(e))}</small></span>${noteHtml(e)}${eigen ? `<span class="aktion"><button data-weg aria-label="${esc(e.titel)} entfernen">×</button><button class="griff" aria-label="${esc(e.titel)} verschieben, Pfeiltasten hoch und runter">≡</button></span>` : ''}</li>`).join('');
  $('rangStart').hidden = !eigen || da || !alle.length;
  $('ausBewertung').hidden = !bewertet;
  $('rangTeilen').hidden = !liste.length;
  $('rangWeg').hidden = !eigen || !da;
  $('kandidatenBlock').hidden = !eigen || !da;
  if (!eigen || !da) return;
  const drin = new Set(liste.map(e => e.id));
  const rest = alle.filter(e => !drin.has(e.id)).sort((a, b) => (rang === 'top' ? (b.note || 0) - (a.note || 0) : (a.note || 11) - (b.note || 11)) || a.titel.localeCompare(b.titel, 'de'));
  $('kandidatenTitel').textContent = liste.length >= PLAETZE ? 'Alle 10 Plätze sind belegt' : `Antippen für Platz ${liste.length + 1}`;
  $('kandidaten').innerHTML = liste.length >= PLAETZE ? '<li class="leer">Entferne einen Titel mit ×, um einen anderen aufzunehmen.</li>'
    : rest.map(e => `<li><button class="zeile" data-dazu="${esc(e.id)}"><i class="${e.art}"></i><span><strong>${esc(e.titel)}</strong><small>${esc(zusatz(e))}</small></span>${noteHtml(e)}</button></li>`).join('') || '<li class="leer">Keine weiteren Einträge.</li>';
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
  $('noten').innerHTML = Array.from({ length: 10 }, (_, i) => `<button type="button" data-note="${i + 1}">${i + 1}</button>`).join('');
  bogenZeichnen();
  $('bogen').showModal();
  if (!e) $('titel').focus();
}

function bogenZeichnen() {
  $('arten').innerHTML = artKnoepfe(form.art);
  $('wannLabel').textContent = ARTEN[form.art].wann;
  $('noten').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.note === form.note));
  $('wann').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.wann === form.wann));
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
    if (alt) Object.assign(alt, werte); else daten.eintraege.push({ id: neueId(), ...werte, erstellt: Date.now() });
  });
  if (!ok) return;
  if (weiter) {
    form.note = null; $('titel').value = ''; $('notiz').value = '';
    bogenZeichnen(); hinweis(`„${titel}“ gespeichert.`); $('titel').focus();
  } else {
    $('bogen').close();
    melden(j === jahr ? 'Gespeichert.' : `Unter ${j} gespeichert.`);
  }
}

$('arten').onclick = e => { const a = e.target.dataset.art; if (a) { form.art = a; bogenZeichnen(); } };
$('noten').onclick = e => { const n = +e.target.dataset.note; if (n) { form.note = form.note === n ? null : n; bogenZeichnen(); } };
$('wann').onclick = e => { const w = e.target.dataset.wann; if (w) { form.wann = w; bogenZeichnen(); } };
$('titel').oninput = doppeltPruefen;
$('formular').onsubmit = e => { e.preventDefault(); bogenSpeichern(false); };
$('naechster').onclick = () => bogenSpeichern(true);
$('loeschen').onclick = () => {
  const alt = daten.eintraege.find(e => e.id === form.id);
  $('bogen').close();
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
  for (const a in entwurf) if (Array.isArray(alt[a])) entwurf[a] = alt[a].map(z => ({ titel: String(z?.titel ?? ''), note: Number.isInteger(z?.note) && z.note >= 1 && z.note <= 10 ? z.note : null }));
} catch {}

const gefuellt = a => entwurf[a].filter(z => z.titel.trim());
function entwurfMerken() {
  const voll = Object.values(entwurf).flat().some(z => z.titel.trim() || z.note);
  try { voll ? localStorage.setItem(ENTWURF, JSON.stringify(entwurf)) : localStorage.removeItem(ENTWURF); } catch {}
}

const zeileHtml = (z, i) => `<div class="tabellenzeile"><input data-feld="titel" value="${esc(z.titel)}" aria-label="Titel ${i + 1}" autocomplete="off" autocapitalize="sentences" maxlength="200" enterkeyhint="next"><select data-feld="note" aria-label="Bewertung ${i + 1}"><option value="">–</option>${Array.from({ length: 10 }, (_, n) => `<option${z.note === n + 1 ? ' selected' : ''}>${n + 1}</option>`).join('')}</select></div>`;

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
  $('sammelbogen').showModal();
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
  const neu = zeilen.map(s => { const m = s.match(/^(.*\S)\s*[;|\t]\s*(10|[1-9])$/); return { titel: (m ? m[1] : s).slice(0, 200), note: m ? +m[2] : null }; });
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
  const neu = Object.keys(ARTEN).flatMap(a => gefuellt(a).map(z => ({ id: neueId(), art: a, titel: z.titel.trim(), note: z.note, datum: null, jahr, notiz: '', geaendert: t })))
    .map((x, i) => ({ ...x, erstellt: t + i }));
  if (!neu.length) return;
  if (!aendern(() => { daten.eintraege.push(...neu); ansicht = 'liste'; if (art !== 'alle' && neu.some(x => x.art !== art)) art = 'alle'; }, neu.length)) return;
  for (const a in entwurf) entwurf[a] = [];
  entwurfMerken();
  $('sammelbogen').close();
  const ids = new Set(neu.map(x => x.id));
  melden(`${anzahl(neu.length, 'Eintrag', 'Einträge')} gespeichert.`, () => aendern(() => { daten.eintraege = daten.eintraege.filter(x => !ids.has(x.id)); }));
};

/* ---------- Backup ---------- */

async function sichern() {
  const inhalt = JSON.stringify({ app: 'jahrestracker', version: 1, eintraege: daten.eintraege, raenge: daten.raenge }, null, 1);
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
  $('ladebogen').showModal();
};
function uebernehmen(neu) {
  const alt = daten;
  daten = neu; $('ladebogen').close(); 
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

$('podest').innerHTML = Object.entries(ARTEN).map(([k, a]) => `<button class="${k}" data-art="${k}"><b></b><span>${a.viele}</span></button>`).join('');
$('podest').onclick = e => { const a = e.target.closest('button')?.dataset.art; if (a) { art = art === a ? 'alle' : a; zeichnen(); } };
$('alle').onclick = () => { art = 'alle'; zeichnen(); };
const zuJahr = j => { jahr = j; zeichnen(); };
$('jahrZurueck').onclick = () => zuJahr(jahr - 1);
$('jahrVor').onclick = () => zuJahr(jahr + 1);
$('neu').onclick = () => bogenOeffnen(null);
document.querySelectorAll('[data-ansicht]').forEach(b => b.onclick = () => { ansicht = b.dataset.ansicht; rang = b.dataset.rang || rang; zeichnen(); scrollTo(0, 0); });
document.querySelectorAll('[data-zu]').forEach(b => b.onclick = () => b.closest('dialog').close());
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
  const text = [rangName(), ...rangliste().map((e, i) => `${i + 1}. ${e.titel}${e.note ? ` (${e.note}/10)` : ''}`)].join('\n');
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
  li.classList.add('zieht');
  // Am Fenster lauschen: Beim Umhängen im DOM ginge ein Pointer-Capture verloren.
  const bewegen = ev => {
    const ziel = [...ol.children].find(l => { const r = l.getBoundingClientRect(); return l !== li && ev.clientY > r.top && ev.clientY < r.bottom; });
    if (ziel) {
      const runter = li.compareDocumentPosition(ziel) & Node.DOCUMENT_POSITION_FOLLOWING, r = ziel.getBoundingClientRect(), mitte = r.top + r.height / 2;
      if (runter ? ev.clientY > mitte : ev.clientY < mitte) ziel[runter ? 'after' : 'before'](li);
    }
    if (ev.clientY < 90) scrollBy(0, -10); else if (ev.clientY > innerHeight - 130) scrollBy(0, 10);
  };
  const ende = () => {
    removeEventListener('pointermove', bewegen); removeEventListener('pointerup', ende); removeEventListener('pointercancel', ende);
    li.classList.remove('zieht');
    if (idsAusDom().join() !== vorher) rangSetzen(idsAusDom());
  };
  addEventListener('pointermove', bewegen); addEventListener('pointerup', ende); addEventListener('pointercancel', ende);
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
$('version').textContent = `Version ${VERSION}`;
// Nach einem Update einmal Bescheid geben, beim allerersten Start nicht.
try {
  const k = SCHLUESSEL + '-version', alt = localStorage.getItem(k);
  if (alt !== String(VERSION)) {
    localStorage.setItem(k, VERSION);
    if (alt || daten.eintraege.length) melden(`Neue Version ${VERSION} ist da.`);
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
