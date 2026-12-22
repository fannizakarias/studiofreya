/* ═══════════════════════════════════════════════════════════════════
   Studio Freya — foglalási Worker

   Ez az a darab, ami emlékszik. A honlap statikus (GitHub Pages), ezért
   önmagában nem tud arról tudni, hogy két közzététel között valaki
   lefoglalt egy időpontot. Ez a Worker jegyzi fel, és mondja meg a
   következő látogatónak, hogy az az óra már foglalt.

   Végpontok:
     GET  /api/ping                     — életjel (teszthez)
     GET  /api/foglalt                  — nyilvános: mely órák foglaltak
     POST /api/foglalas                 — nyilvános: új foglalás rögzítése
     POST /api/utalvany                 — nyilvános: ajándékutalvány-rendelés (időpont nélkül)
     POST /api/berlet                   — nyilvános: egy bérletkód egyenlege évenként
     POST /api/berlet-rendeles          — nyilvános: új stúdióbérlet vagy feltöltés rendelése
     GET  /api/berletek                 — admin: az összes bérlet, feltöltésekkel és használattal
     POST /api/berlet/aktival           — admin: kifizetett bérletrendelés aktiválása (kód / feltöltés)
     POST /api/berlet/adatok            — admin: a bérlethez mentett vásárlói adatok átírása
     GET  /api/foglalasok               — admin: az összes foglalás (a tartott órákkal)
     POST /api/foglalas/<id>/megerosit  — admin: véglegesítés (nem jár le)
     POST /api/foglalas/<id>/torol      — admin: időpont felszabadítása
     POST /api/foglalas/<id>/visszaallit — admin: lemondás visszavonása
     POST /api/foglalas/<id>/athelyez   — admin: átidőzítés (új nap / órák)
     GET  /api/instagram                — nyilvános: a stúdió legutóbbi Instagram-posztjai
     GET  /api/instagram/kep/<id>       — nyilvános: egy poszt képe (a Worker hozza át)

   Tárolás (Cloudflare KV):
     slot:<ÉÉÉÉ-HH-NN>:<ÓÓ>  → a foglalás azonosítója
                               (visszaigazolásig lejárati idővel)
     fog:<id>                → a foglalás teljes adatlapja
     ber:<KÓD>               → a bérlet tulajdonosa (név, e-mail, telefon)
     berf:<KÓD>:<rendelés>   → egy feltöltés (metaadat: év, órák száma)
     berh:<KÓD>:<foglalás>   → egy felhasználás (metaadat: nap, órák)
     rl:<ip>                 → percenkénti darabszám (spam ellen)
     ig:token                → az Instagram-token, megújítva (lásd lent)
     ig:posztok              → a legutóbb lekért posztok listája
   ═══════════════════════════════════════════════════════════════════ */

const MIN_HOUR = 8;    // a honlap naptárával egyezik (js/main.js)
const MAX_HOUR = 18;
/* Karácsonyi hosszabbított nyitvatartás (js/main.js KESOI_ZARAS-szal egyezik). */
const KESOI_ZARAS = { tol: '2026-11-14', ig: '2026-12-31', ora: 20 };
function zaroOra(datum) {
  return datum >= KESOI_ZARAS.tol && datum <= KESOI_ZARAS.ig ? KESOI_ZARAS.ora : MAX_HOUR;
}

const REC_TTL = 60 * 60 * 24 * 730;   // a foglalás adatlapja 2 évig marad meg
const RL_WINDOW = 60 * 60;            // spamszűrés ablaka: 1 óra
const RL_MAX = 5;                     // óránként legfeljebb ennyi foglalás egy IP-ről

/* ─── Válasz-segédek ─────────────────────────────────────────────── */

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || 'https://www.studiofreya.hu,https://studiofreya.hu')
    .split(',').map(s => s.trim()).filter(Boolean);
  // A helyi admin (localhost) is hívhatja — ott fut az admin felület.
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const ok = allowed.includes(origin) || isLocal;
  const fejek = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  // Ismeretlen origin esetén nem küldünk engedélyt — a böngésző így elzárja
  // a választ. (A CORS csak a böngészőt köti; a végpont védelmét a
  // darabszám-korlát és az admin jelszó adja, nem ez.)
  if (ok) fejek['Access-Control-Allow-Origin'] = origin;
  return fejek;
}

function json(obj, status, request, env) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(request, env) },
  });
}

/* ─── Ellenőrzések ───────────────────────────────────────────────── */

function ma() {
  // A stúdió magyar időben működik; a dátumhatárt is eszerint húzzuk meg.
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Budapest' });
}

/* Szövegmező tisztítása: hossz-korlát, vezérlőkarakterek kiszűrése, és a
   táblázatkezelő-képlet kezdőkarakterek eltávolítása a szöveg elejéről.
   Ez utóbbi azért kell, mert az adat a foglalasok.csv-be kerül, amit Excel
   is megnyithat — egy "=..." kezdetű névből ott képlet lenne. A "+" és a "-"
   szándékosan maradhat, mert a telefonszámok azzal kezdődnek. */
function tisztit(v, max) {
  return String(v == null ? '' : v)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/^[=@\t]+/, '')
    .trim()
    .slice(0, max || 300);
}

/* A beérkező foglalás átvizsgálása. Visszaad egy hibaüzenetet, vagy null-t,
   ha minden rendben. A honlap már validál, de ide bármi érkezhet. */
function ellenoriz(b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.datum)) return 'Hibás dátum.';
  if (b.datum < ma()) return 'A megadott nap már elmúlt.';

  const ora = Number(b.ora);
  if (!Number.isInteger(ora) || ora < MIN_HOUR || ora >= zaroOra(b.datum)) return 'Hibás időpont.';

  const orak = Number(b.orak);
  // A honlap stúdióbérlésnél 2 óránál hosszabb foglalást is enged (a
  // "+ bővítés" gombbal) — a felső határ itt csak a nyitvatartás.
  if (!Number.isInteger(orak) || orak < 1) return 'Hibás időtartam.';
  if (ora + orak > zaroOra(b.datum)) return 'A foglalás túlnyúlik a nyitvatartáson.';

  if (!b.nev) return 'A név megadása kötelező.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email || '')) return 'Hibás e-mail cím.';
  // A telefonszám a honlapon nem kötelező, ezért itt sem az.

  return null;
}

function orakListaja(ora, orak) {
  const out = [];
  for (let i = 0; i < orak; i++) out.push(ora + i);
  return out;
}

function slotKulcs(datum, ora) {
  return `slot:${datum}:${String(ora).padStart(2, '0')}`;
}

/* ─── Admin azonosítás ───────────────────────────────────────────── */

/* Állandó idejű összehasonlítás, hogy a token ne legyen kitalálható
   a válaszidőből. */
function egyezik(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let k = 0;
  for (let i = 0; i < a.length; i++) k |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return k === 0;
}

function adminE(request, env) {
  const fej = request.headers.get('Authorization') || '';
  const token = fej.startsWith('Bearer ') ? fej.slice(7) : '';
  return Boolean(env.ADMIN_TOKEN) && egyezik(token, env.ADMIN_TOKEN);
}

/* ─── Végpontok ──────────────────────────────────────────────────── */

/* Nyilvános: mely órák foglaltak. A kulcs neve önmagában elárulja a napot
   és az órát, ezért egyetlen listázás elég — az értékeket nem kell
   beolvasni, így gyors és kevés műveletet használ. */
async function foglaltLista(request, env) {
  const mai = ma();
  const foglalt = {};
  let cursor;
  do {
    const res = await env.FOGLALASOK.list({ prefix: 'slot:', cursor, limit: 1000 });
    for (const k of res.keys) {
      const [, datum, ora] = k.name.split(':');
      if (!datum || datum < mai) continue;      // a múlt nem érdekes
      (foglalt[datum] ||= []).push(Number(ora));
    }
    cursor = res.list_complete ? null : res.cursor;
  } while (cursor);

  for (const d of Object.keys(foglalt)) foglalt[d].sort((a, b) => a - b);

  return json(foglalt, 200, request, env);
}

/* Nyilvános: új foglalás. Ez az egyetlen írható végpont kívülről, ezért
   itt van óránkénti darabszám-korlát IP-címenként. */
async function ujFoglalas(request, env) {
  // Méretkorlát: egy foglalás pár száz bájt, minden ezen felüli gyanús.
  const meret = Number(request.headers.get('Content-Length') || 0);
  if (meret > 16 * 1024) {
    return json({ error: 'Túl nagy kérés.' }, 413, request, env);
  }

  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'Hibás kérés.' }, 400, request, env);
  }

  /* Bérletes foglalásnál nem kérjük be újra a nevet és az elérhetőséget:
     a bérlethez mentett adatokkal rögzítjük. */
  const berletKod = kodTisztit(b.berlet_kod);
  let tulaj = null;
  if (berletKod) {
    if (await kodTiltva(env, request)) return json({ error: KOD_TILTVA, berlet: true }, 429, request, env);
    tulaj = await env.FOGLALASOK.get(`ber:${berletKod}`, 'json');
    if (!tulaj) {
      await rosszKod(env, request);
      return json({ error: NINCS_BERLET, berlet: true }, 422, request, env);
    }
    Object.assign(b, { nev: tulaj.nev, email: tulaj.email, telefon: tulaj.telefon });
  }

  const hiba = ellenoriz(b);
  if (hiba) return json({ error: hiba }, 400, request, env);

  /* Bérlettel fizetett foglalás: a kódnak léteznie kell, és a foglalás évére
     legalább egy óra kell, hogy maradt legyen rajta. Ha a foglalás hosszabb,
     a megmaradt órákat levonjuk, a többi óra díját (további óradíj) a vendég
     készpénzzel vagy átutalással fizeti; a számlát a bérlethez mentett adatokra állítjuk ki. */
  let fedezet = null;
  if (berletKod) {
    if (tisztit(b.tipus, 60) !== 'Stúdióbérlés') {
      return json({ error: 'A bérlet csak stúdióbérlésre használható.', berlet: true }, 422, request, env);
    }
    fedezet = await berletFedezet(env, berletKod, b.datum, Number(b.orak));
    if (fedezet.error) return json({ error: fedezet.error, berlet: true }, 422, request, env);
    if (fedezet.plusz) {
      if (!PLUSZ_FIZETES.includes(tisztit(b.plusz_fizetes, 40))) {
        return json({ error: 'Válaszd ki, hogyan fizeted a bérleten felüli órákat.' }, 400, request, env);
      }
      Object.assign(b, { szamlazasi_nev: tulaj.szamlazasi_nev, szamlazasi_cim: tulaj.szamlazasi_cim, adoszam: tulaj.adoszam });
    }
  }
  const zar = karacsonyZar(b.datum, Boolean(berletKod));
  if (zar) return json({ error: zar, zarolt: true }, 403, request, env);

  // Spamszűrés
  const ip = request.headers.get('CF-Connecting-IP') || 'ismeretlen';
  const rlKulcs = `rl:${ip}`;
  const eddig = Number(await env.FOGLALASOK.get(rlKulcs)) || 0;
  // A bérletes foglalásnak a bérlet egyenlege szab határt, nem a darabszám.
  if (eddig >= RL_MAX && !berletKod) {
    return json({ error: 'Túl sok foglalási kísérlet. Próbáld később, vagy hívj minket.' }, 429, request, env);
  }

  const ora = Number(b.ora);
  const orak = Number(b.orak);
  const orakLista = orakListaja(ora, orak);

  const ar = foglalasAra(b, orak, fedezet);
  if (ar.error) return json({ error: ar.error }, 400, request, env);

  // Ütközés-vizsgálat: foglalt-e már bármelyik érintett óra
  for (const h of orakLista) {
    if (await env.FOGLALASOK.get(slotKulcs(b.datum, h))) {
      return json({
        error: 'Ezt az időpontot időközben lefoglalták. Kérlek válassz másikat.',
        utkozes: true,
      }, 409, request, env);
    }
  }

  const id = crypto.randomUUID();
  const submittedAt = new Date().toISOString();
  const holdNap = Number(env.HOLD_DAYS || 4);
  const holdTtl = Math.max(60, Math.round(holdNap * 24 * 60 * 60));

  const rekord = {
    id,
    submittedAt,
    allapot: 'fuggo',            // 'fuggo' → 'megerositve' | 'torolve'
    datum: b.datum,
    ora,
    orak,
    idopont: `${String(ora).padStart(2, '0')}:00 – ${String(ora + orak).padStart(2, '0')}:00`,
    idotartam: `${orak} óra`,
    tipus: ar.tipus,
    csomag: ar.csomag,
    ar: ar.ar,
    nev: tisztit(b.nev, 120),
    email: tisztit(b.email, 160),
    telefon: tisztit(b.telefon, 40),
    szemelyek: tisztit(b.szemelyek, 10),
    megjegyzes: tisztit(b.megjegyzes, 2000),
    fizetesi_mod: !fedezet ? tisztit(b.fizetesi_mod, 40)
      : fedezet.plusz ? `${BERLET_TIPUS} + ${tisztit(b.plusz_fizetes, 40)}` : BERLET_TIPUS,
    szamlazasi_nev: tisztit(b.szamlazasi_nev, 160),
    szamlazasi_cim: tisztit(b.szamlazasi_cim, 300),
    adoszam: tisztit(b.adoszam, 40),
    utalvany_kod: tisztit(b.utalvany_kod, 20).toUpperCase(),
    ...(berletKod ? { berlet_kod: berletKod, berlet_levont: fedezet.levon } : {}),
  };

  // Előbb az órák foglalása, utána az adatlap — így ha félúton elszáll,
  // inkább legyen egy foglalt óra adatlap nélkül (látod és felszabadíthatod),
  // mint egy adatlap, amit közben más lefoglalt.
  for (const h of orakLista) {
    await env.FOGLALASOK.put(slotKulcs(b.datum, h), id, { expirationTtl: holdTtl, metadata: { id } });
  }
  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });
  if (berletKod) await berletLevon(env, rekord);
  else await env.FOGLALASOK.put(rlKulcs, String(eddig + 1), { expirationTtl: RL_WINDOW });

  return json({ ok: true, id, lejar: holdNap }, 201, request, env);
}

/* Az árak — szándékosan itt, nem a kérésből: az árat a vásárló böngészője
   nem írhatja át. Mindig a foglalás LEADÁSÁNAK napján érvényes árlista számít
   (nem a foglalt napé), így a 2026. december 31-ig leadott foglalás 2027-re is
   a 2026-os áron rögzül. Újabb árlista a lista elejére kerül; ugyanez van a
   js/main.js-ben és a js/admin.js-ben (ARLISTAK) — ha ott változik, itt is át
   kell írni, és újra közzétenni a Workert (npx wrangler deploy). */
const ARLISTAK = [
  { tol: '2027-01-01', elsoOra: 13000, tovabbiOra: 11000,
    csomagok: { 'Kis csomag': 30000, 'Közepes csomag': 50000, 'Nagy csomag': 70000 } },
  { tol: '0000-00-00', elsoOra: 10000, tovabbiOra: 8000,
    csomagok: { 'Kis csomag': 25000, 'Közepes csomag': 45000, 'Nagy csomag': 65000 } },
];
const arlista = nap => ARLISTAK.find(a => a.tol <= nap);
const CSOMAG_ORAK = { 'Kis csomag': 1, 'Közepes csomag': 1, 'Nagy csomag': 2 };
const berlesAra = orak => {
  const a = arlista(ma());
  return a.elsoOra + (orak - 1) * a.tovabbiOra;
};

// Ugyanabban az alakban, ahogy a honlap írja ki: "25 000 Ft", nem törő szóközzel.
const forint = n => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Ft`;

/* A foglalás típusa, csomagja és ára a Worker saját árlistájából. A típus és
   a csomag is csak a honlapon választható értékek egyike lehet. */
function foglalasAra(b, orak, fedezet) {
  const tipus = tisztit(b.tipus, 60);
  if (tipus === 'Stúdióbérlés') {
    // Bérletnél a levont órákat a bérlet megvásárlásakor már kifizették; a bérleten felüli órák a további óra díjába kerülnek.
    return { tipus, csomag: '', ar: forint(fedezet ? fedezet.plusz * arlista(ma()).tovabbiOra : berlesAra(orak)) };
  }
  if (tipus === 'Stúdiófotózás') {
    const csomag = tisztit(b.csomag, 120);
    if (!Object.hasOwn(CSOMAG_ORAK, csomag)) return { error: 'Hibás csomag.' };
    if (CSOMAG_ORAK[csomag] !== orak) return { error: 'Hibás időtartam.' };
    return { tipus, csomag, ar: forint(arlista(ma()).csomagok[csomag]) };
  }
  return { error: 'Hibás foglalástípus.' };
}

/* Nyilvános: ajándékutalvány-rendelés. Időpontot nem foglal, csak az
   adatlapot rögzíti, hogy az admin letölthesse. A dátum a rendelés napja
   (a bevétel ehhez tartozik). Ugyanaz a darabszám-korlát vonatkozik rá, mint
   a foglalásra. */
async function ujUtalvany(request, env) {
  const meret = Number(request.headers.get('Content-Length') || 0);
  if (meret > 16 * 1024) {
    return json({ error: 'Túl nagy kérés.' }, 413, request, env);
  }

  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'Hibás kérés.' }, 400, request, env);
  }

  const csomag = tisztit(b.csomag, 120);
  if (!Object.hasOwn(CSOMAG_ORAK, csomag)) return json({ error: 'Hibás csomag.' }, 400, request, env);
  if (!b.nev) return json({ error: 'A név megadása kötelező.' }, 400, request, env);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email || '')) return json({ error: 'Hibás e-mail cím.' }, 400, request, env);

  const ip = request.headers.get('CF-Connecting-IP') || 'ismeretlen';
  const rlKulcs = `rl:${ip}`;
  const eddig = Number(await env.FOGLALASOK.get(rlKulcs)) || 0;
  if (eddig >= RL_MAX) {
    return json({ error: 'Túl sok kísérlet. Próbáld később, vagy hívj minket.' }, 429, request, env);
  }

  const id = crypto.randomUUID();
  const rekord = {
    id,
    submittedAt: new Date().toISOString(),
    allapot: 'fuggo',
    datum: ma(),
    idopont: '',
    idotartam: '',
    tipus: 'Ajándékutalvány',
    csomag,
    ar: forint(arlista(ma()).csomagok[csomag]),
    nev: tisztit(b.nev, 120),
    email: tisztit(b.email, 160),
    telefon: tisztit(b.telefon, 40),
    szemelyek: '',
    megjegyzes: tisztit(b.megjegyzes, 2000),
    fizetesi_mod: 'Átutalás',
    szamlazasi_nev: tisztit(b.szamlazasi_nev, 160),
    szamlazasi_cim: tisztit(b.szamlazasi_cim, 300),
    adoszam: tisztit(b.adoszam, 40),
    utalvany_nev: tisztit(b.utalvany_nev, 60),
    utalvany_minta: /^[2-4]$/.test(String(b.utalvany_minta)) ? String(b.utalvany_minta) : '2',
  };

  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });
  await env.FOGLALASOK.put(rlKulcs, String(eddig + 1), { expirationTtl: RL_WINDOW });

  return json({ ok: true, id }, 201, request, env);
}

/* ─── Karácsonyi időpontok ───────────────────────────────────────────
   A november 1. és december 31. közötti napokra szeptember 1-jétől lehet
   foglalni, stúdióbérlettel már augusztus 1-jétől. Minden évben ugyanígy,
   2027-től. Ugyanez a js/main.js-ben (KARACSONY_NYITAS); ott csak a naptár
   rejti el a napokat, a szabályt ez a rész tartatja be. */
const KARACSONY_NYITAS = { elsoEv: 2027, tol: '11-01', berleteseknek: '08-01', mindenkinek: '09-01' };
function karacsonyZar(datum, berletes) {
  const k = KARACSONY_NYITAS;
  const ev = datum.slice(0, 4);
  if (Number(ev) < k.elsoEv || datum < `${ev}-${k.tol}`) return null;
  const nap = ma();
  if (nap >= `${ev}-${k.mindenkinek}` || (berletes && nap >= `${ev}-${k.berleteseknek}`)) return null;
  return `A ${ev}. évi karácsonyi időszak időpontjai szeptember 1-jén nyílnak meg, stúdióbérlettel augusztus 1-jén.`;
}

/* ─── Stúdióbérlet ───────────────────────────────────────────────────
   55 000 Ft = 5 óra stúdióbérlés. Minden bérletnek
   egy kódja van (SB-XXXX-XXXX); ha elfogy, ugyanaz a kód tölthető fel újra.
   Egy feltöltés egy naptári évre szól: csak abban az évben lévő napra
   használható, a megmaradt órák az év végén elvesznek.

   A feltöltések és a felhasználások külön kulcsok (nem egy közös egyenleg),
   így két egyidejű művelet nem írhatja felül egymást: az egyenleg mindig a
   kettő különbsége. */
const BERLET_TIPUS = 'Stúdióbérlet';
const BERLET = { ar: 55000, ora: 5, tol: '2026-12-20', elsoEv: 2027 };   // tol: ettől a naptól rendelhető; elsoEv: az első év, amelyre szól

/* Melyik évre lehet ma bérletet venni: az idei évre, decemberben a
   következőre is. A BERLET.tol napja előtt még nem rendelhető. */
function berletEvek() {
  const [ev, ho] = ma().split('-').map(Number);
  if (ma() < BERLET.tol) return [];
  return (ho === 12 ? [ev, ev + 1] : [ev]).filter(e => e >= BERLET.elsoEv);
}

const NINCS_BERLET = 'Nincs ilyen bérletkód. Ellenőrizd, vagy írj nekünk.';
/* A bérlethez mentett adatok: ezeket csak az első rendeléskor kell megadni. */
const TULAJ_MEZOK = ['nev', 'email', 'telefon', 'szamlazasi_nev', 'szamlazasi_cim', 'adoszam'];
const tulajAdatok = r => Object.fromEntries(TULAJ_MEZOK.map(m => [m, r[m] || '']));

const kodTisztit = v => tisztit(v, 20).toUpperCase().replace(/[^A-Z0-9-]/g, '');

/* Bérletkód-próbálgatás ellen: egy IP-ről óránként legfeljebb ennyi rossz kód;
   utána egy óráig (az utolsó rossz próbától számítva) semmilyen kódot nem fogadunk el. */
const KOD_RL_MAX = 20;
const KOD_TILTVA = 'Túl sok hibás bérletkód. Próbáld újra egy óra múlva, vagy írj nekünk.';
const kodRlKulcs = request => `rlk:${request.headers.get('CF-Connecting-IP') || 'ismeretlen'}`;
async function kodTiltva(env, request) {
  return (Number(await env.FOGLALASOK.get(kodRlKulcs(request))) || 0) >= KOD_RL_MAX;
}
async function rosszKod(env, request) {
  const kulcs = kodRlKulcs(request);
  const eddig = Number(await env.FOGLALASOK.get(kulcs)) || 0;
  await env.FOGLALASOK.put(kulcs, String(eddig + 1), { expirationTtl: RL_WINDOW });
}

/* Összetéveszthető karakterek (0/O, 1/I/L) nélkül; nem kitalálható. */
function ujBerletKod() {
  const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const s = [...crypto.getRandomValues(new Uint8Array(8))].map(x => ABC[x % ABC.length]).join('');
  return `SB-${s.slice(0, 4)}-${s.slice(4)}`;
}

async function listaz(env, prefix) {
  const ki = [];
  let cursor;
  do {
    const res = await env.FOGLALASOK.list({ prefix, cursor, limit: 1000 });
    ki.push(...res.keys);
    cursor = res.list_complete ? null : res.cursor;
  } while (cursor);
  return ki;
}

/* Feltöltések és felhasználások → évenkénti egyenleg. */
function berletEgyenleg(feltoltesek, hasznalatok) {
  const evek = {};
  const ev = e => (evek[e] ||= { osszes: 0, maradt: 0 });
  for (const f of feltoltesek) { ev(f.ev).osszes += f.db; ev(f.ev).maradt += f.db; }
  for (const h of hasznalatok) ev(h.datum.slice(0, 4)).maradt -= h.orak;
  return evek;
}

/* Egy bérlet évenkénti egyenlege; null, ha nincs ilyen kód. */
async function berletEvenkent(env, kod) {
  if (!kod || !await env.FOGLALASOK.get(`ber:${kod}`)) return null;
  const f = await listaz(env, `berf:${kod}:`);
  const h = await listaz(env, `berh:${kod}:`);
  return berletEgyenleg(f.map(k => k.metadata), h.map(k => k.metadata));
}

async function berletHiba(env, kod, datum, orak) {
  const evek = await berletEvenkent(env, kod);
  if (!evek) return NINCS_BERLET;
  const ev = datum.slice(0, 4);
  const e = evek[ev];
  if (!e || !e.osszes) return `Ez a bérlet a ${ev}. évre nincs feltöltve.`;
  if (e.maradt < orak) {
    return `A bérleteden a ${ev}. évre ${Math.max(0, e.maradt)} óra maradt, ehhez a foglaláshoz ${orak} kell. Válassz rövidebb időt, vagy töltsd fel a bérletet.`;
  }
  return null;
}

/* Foglaláskor: mennyi órát fedez a bérlet. Legalább egy óra kell; ami efölött van,
   az a bérleten felüli (fizetendő) óra. */
const PLUSZ_FIZETES = ['Készpénz', 'Átutalás'];
async function berletFedezet(env, kod, datum, orak) {
  const evek = await berletEvenkent(env, kod);
  if (!evek) return { error: NINCS_BERLET };
  const ev = datum.slice(0, 4);
  const e = evek[ev];
  if (!e || !e.osszes) return { error: `Ez a bérlet a ${ev}. évre nincs feltöltve.` };
  if (e.maradt < 1) return { error: `A bérleteden a ${ev}. évre nem maradt óra. Töltsd fel a bérletet, vagy foglalj bérlet nélkül.` };
  const levon = Math.min(e.maradt, orak);
  return { levon, plusz: orak - levon };
}

/* A levont órák: régebbi foglalásnál (berlet_levont nélkül) a foglalás teljes hossza. */
const levontOrak = rekord => rekord.berlet_levont ?? rekord.orak;

async function berletLevon(env, rekord) {
  await env.FOGLALASOK.put(`berh:${rekord.berlet_kod}:${rekord.id}`, '1', {
    expirationTtl: REC_TTL, metadata: { datum: rekord.datum, orak: levontOrak(rekord) },
  });
}

async function berletFeltolt(env, rekord) {
  await env.FOGLALASOK.put(`berf:${rekord.berlet_kod}:${rekord.id}`, '1', {
    expirationTtl: REC_TTL,
    metadata: { ev: rekord.berlet_ev, db: BERLET.ora, ido: new Date().toISOString() },
  });
}

/* Nyilvános: egy kód egyenlege. Nevet és e-mail-címet nem ad vissza. */
async function berletLekerdez(request, env) {
  const b = await request.json().catch(() => ({}));
  const kod = kodTisztit(b && b.kod);
  if (await kodTiltva(env, request)) return json({ error: KOD_TILTVA }, 429, request, env);
  const evek = await berletEvenkent(env, kod);
  if (!evek) {
    await rosszKod(env, request);
    return json({ error: NINCS_BERLET }, 404, request, env);
  }
  return json({ ok: true, kod, evek }, 200, request, env);
}

/* Nyilvános: új bérlet vagy feltöltés rendelése. Mint az utalványnál: csak az
   adatlap készül el, a bérlet az átutalás után, az adminban aktiválódik. */
async function ujBerletRendeles(request, env) {
  if (Number(request.headers.get('Content-Length') || 0) > 16 * 1024) {
    return json({ error: 'Túl nagy kérés.' }, 413, request, env);
  }
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'Hibás kérés.' }, 400, request, env);
  }
  const ev = Number(b.berlet_ev);
  if (ma() < BERLET.tol) return json({ error: 'A stúdióbérlet még nem rendelhető.', berlet: true }, 422, request, env);
  if (!berletEvek().includes(ev)) return json({ error: 'Erre az évre most nem rendelhető bérlet.', berlet: true }, 422, request, env);

  const kod = kodTisztit(b.berlet_kod);
  if (kod && await kodTiltva(env, request)) return json({ error: KOD_TILTVA, berlet: true }, 429, request, env);
  const tulaj = kod ? await env.FOGLALASOK.get(`ber:${kod}`, 'json') : null;
  if (kod && !tulaj) {
    await rosszKod(env, request);
    return json({ error: NINCS_BERLET, berlet: true }, 422, request, env);
  }

  // Feltöltésnél elég a kód: mindig a bérlethez mentett adatokkal megy a rendelés.
  if (tulaj) Object.assign(b, tulajAdatok(tulaj));
  if (!b.nev) return json({ error: 'A név megadása kötelező.' }, 400, request, env);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email || '')) return json({ error: 'Hibás e-mail cím.' }, 400, request, env);

  const rlKulcs = `rl:${request.headers.get('CF-Connecting-IP') || 'ismeretlen'}`;
  const eddig = Number(await env.FOGLALASOK.get(rlKulcs)) || 0;
  if (eddig >= RL_MAX) {
    return json({ error: 'Túl sok kísérlet. Próbáld később, vagy hívj minket.' }, 429, request, env);
  }

  const id = crypto.randomUUID();
  const rekord = {
    id,
    submittedAt: new Date().toISOString(),
    allapot: 'fuggo',
    datum: ma(),
    idopont: '',
    idotartam: '',
    tipus: BERLET_TIPUS,
    csomag: `${ev}. évi bérlet, ${kod ? 'feltöltés' : 'új'}`,
    ar: forint(BERLET.ar),
    nev: tisztit(b.nev, 120),
    email: tisztit(b.email, 160),
    telefon: tisztit(b.telefon, 40),
    szemelyek: '',
    megjegyzes: tisztit(b.megjegyzes, 2000),
    fizetesi_mod: 'Átutalás',
    szamlazasi_nev: tisztit(b.szamlazasi_nev, 160),
    szamlazasi_cim: tisztit(b.szamlazasi_cim, 300),
    adoszam: tisztit(b.adoszam, 40),
    berlet_ev: ev,
    berlet_kod: kod,
  };
  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });
  await env.FOGLALASOK.put(rlKulcs, String(eddig + 1), { expirationTtl: RL_WINDOW });
  return json({ ok: true, id }, 201, request, env);
}

/* Admin: kifizetett rendelés aktiválása. Új bérletnél kódot ad, feltöltésnél
   a meglévő kódra teszi az órákat. Újra hívva nem tölt fel kétszer (a
   feltöltés kulcsa a rendelés azonosítója), csak visszaadja a kódot. */
async function berletAktival(request, env) {
  const b = await request.json().catch(() => ({}));
  const nyers = await env.FOGLALASOK.get(`fog:${b && b.id}`);
  const rekord = nyers && JSON.parse(nyers);
  if (!rekord || rekord.tipus !== BERLET_TIPUS) return json({ error: 'Nincs ilyen bérletrendelés.' }, 404, request, env);
  if (rekord.allapot === 'torolve') return json({ error: 'Ezt a rendelést lemondták.' }, 400, request, env);

  if (!rekord.berlet_aktiv) {
    rekord.berlet_kod ||= ujBerletKod();
    const regi = await env.FOGLALASOK.get(`ber:${rekord.berlet_kod}`, 'json');
    // Feltöltésnél a tulajdonos adatai maradnak; az újraírás a 2 éves megőrzést is újraindítja.
    const tulaj = regi || { kod: rekord.berlet_kod, letrehozva: new Date().toISOString(), ...tulajAdatok(rekord) };
    await env.FOGLALASOK.put(`ber:${rekord.berlet_kod}`, JSON.stringify(tulaj), { expirationTtl: REC_TTL });
    await berletFeltolt(env, rekord);
    rekord.berlet_aktiv = true;
    rekord.allapot = 'megerositve';
    await env.FOGLALASOK.put(`fog:${rekord.id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });
  }
  return json({ ok: true, kod: rekord.berlet_kod, ev: rekord.berlet_ev }, 200, request, env);
}

/* Admin: a bérlethez mentett adatok átírása (ha a vendég e-mailben jelzi, hogy
   megváltoztak). A megőrzési idő az utolsó feltöltéstől megy tovább. */
async function berletAdatok(request, env) {
  const b = (await request.json().catch(() => null)) || {};
  const kulcs = `ber:${kodTisztit(b.kod)}`;
  const { value, expiration } = await lejarattal(env, kulcs);
  if (!value) return json({ error: 'Nincs ilyen bérlet.' }, 404, request, env);
  const uj = tulajAdatok(b);
  for (const m of TULAJ_MEZOK) uj[m] = tisztit(uj[m], 300);
  if (!uj.nev) return json({ error: 'A név megadása kötelező.' }, 400, request, env);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(uj.email)) return json({ error: 'Hibás e-mail cím.' }, 400, request, env);
  await env.FOGLALASOK.put(kulcs, JSON.stringify({ ...value, ...uj }), expiration ? { expiration } : { expirationTtl: REC_TTL });
  return json({ ok: true }, 200, request, env);
}

/* Egy kulcs értéke a lejáratával együtt (a KV get a lejáratot nem adja vissza). */
async function lejarattal(env, kulcs) {
  const value = await env.FOGLALASOK.get(kulcs, 'json');
  const k = value && (await listaz(env, kulcs)).find(x => x.name === kulcs);
  return { value, expiration: k && k.expiration };
}

/* Admin: minden bérlet, évenkénti egyenleggel és a felhasználásokkal. */
async function berletek(request, env) {
  const kiFelt = {}, kiHaszn = {};
  for (const k of await listaz(env, 'berf:')) {
    const [, kod, id] = k.name.split(':');
    (kiFelt[kod] ||= []).push({ id, ...k.metadata });
  }
  for (const k of await listaz(env, 'berh:')) {
    const [, kod, id] = k.name.split(':');
    (kiHaszn[kod] ||= []).push({ id, ...k.metadata });
  }
  const ki = [];
  for (const k of await listaz(env, 'ber:')) {
    const t = await env.FOGLALASOK.get(k.name, 'json');
    if (!t) continue;
    const feltoltesek = kiFelt[t.kod] || [];
    const hasznalatok = (kiHaszn[t.kod] || []).sort((a, b) => (a.datum < b.datum ? -1 : 1));
    ki.push({ ...t, feltoltesek, hasznalatok, evek: berletEgyenleg(feltoltesek, hasznalatok) });
  }
  ki.sort((a, b) => (a.letrehozva < b.letrehozva ? 1 : -1));
  return json({ berletek: ki }, 200, request, env);
}

/* Ki tartja most a mai és a jövőbeli órákat: foglalás-azonosító →
   [{ datum, ora, lejar }]. A lejárat (Unix-másodperc) a listázásból jön; az
   azonosító a kulcs metaadatából, a régebbi kulcsoknál az értékből. */
async function tartottOrak(env) {
  const mai = ma();
  const ki = {};
  let cursor;
  do {
    const res = await env.FOGLALASOK.list({ prefix: 'slot:', cursor, limit: 1000 });
    for (const k of res.keys) {
      const [, datum, ora] = k.name.split(':');
      if (!datum || datum < mai) continue;
      const id = (k.metadata && k.metadata.id) || await env.FOGLALASOK.get(k.name);
      if (id) (ki[id] ||= []).push({ datum, ora: Number(ora), lejar: k.expiration || null });
    }
    cursor = res.list_complete ? null : res.cursor;
  } while (cursor);
  return ki;
}

/* Admin: az összes foglalás adatlapja, legújabb elöl. Mindegyikhez odaírjuk,
   hogy most mely óráit tartja (tartott_orak) és mikor jár le a tartás
   (tartas_lejar) — ebből veszi észre az admin, ha egy el nem fogadott
   foglalás időpontja felszabadult, vagy az admin és a szerver szétcsúszott. */
async function foglalasok(request, env) {
  const ki = [];
  let cursor;
  do {
    const res = await env.FOGLALASOK.list({ prefix: 'fog:', cursor, limit: 1000 });
    for (const k of res.keys) {
      const nyers = await env.FOGLALASOK.get(k.name);
      if (nyers) {
        try { ki.push(JSON.parse(nyers)); } catch { /* sérült sor — kihagyjuk */ }
      }
    }
    cursor = res.list_complete ? null : res.cursor;
  } while (cursor);

  const tartott = await tartottOrak(env);
  for (const f of ki) {
    const sajat = (tartott[f.id] || []).filter(s => s.datum === f.datum);
    f.tartott_orak = sajat.map(s => s.ora).sort((a, b) => a - b);
    const lejaratok = sajat.map(s => s.lejar).filter(Boolean);
    f.tartas_lejar = lejaratok.length ? Math.min(...lejaratok) : null;
  }

  ki.sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
  return json({ foglalasok: ki }, 200, request, env);
}

/* A véglegesített óra a foglalás napja után 90 nappal jár le. Nem TTL nélkül
   tesszük el, mert a lejárat nélküli kulcsok évek alatt felhalmozódnának, és
   a nyilvános /api/foglalt listázása egyre lassulna. A múltbeli foglaltság
   senkit nem érdekel — a naptár úgyis csak a mai naptól felfelé néz. */
function veglegesLejarat(datum) {
  const most = Math.floor(Date.now() / 1000);
  const napVege = Math.floor(new Date(`${datum}T23:59:59Z`).getTime() / 1000);
  return Math.max(most + 86400, napVege + 90 * 86400);
}

/* Tartja-e más foglalás a megadott órák valamelyikét? */
async function masTartja(env, datum, orak, id) {
  for (const h of orak) {
    const foglalo = await env.FOGLALASOK.get(slotKulcs(datum, h));
    if (foglalo && foglalo !== id) return true;
  }
  return false;
}

/* Admin: véglegesítés — leveszi a lejárati időt az érintett órákról,
   így a visszaigazolt foglalás nem szabadul fel magától. Ha egy órát
   időközben más foglalás vett át (lejárt a tartás), nem írjuk felül:
   az dupla foglalás, amiről az adminnak tudnia kell. */
async function megerosit(request, env, id) {
  const nyers = await env.FOGLALASOK.get(`fog:${id}`);
  if (!nyers) return json({ error: 'Nincs ilyen foglalás.' }, 404, request, env);

  const rekord = JSON.parse(nyers);
  const orak = orakListaja(rekord.ora, rekord.orak);
  if (await masTartja(env, rekord.datum, orak, id)) {
    return json({
      error: 'Az időpont egy részét időközben más foglalás vette át.',
      utkozes: true,
    }, 409, request, env);
  }
  const lejarat = veglegesLejarat(rekord.datum);
  for (const h of orak) {
    await env.FOGLALASOK.put(slotKulcs(rekord.datum, h), id, { expiration: lejarat, metadata: { id } });
  }
  rekord.allapot = 'megerositve';
  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });

  return json({ ok: true }, 200, request, env);
}

/* Admin: az időpont felszabadítása (lemondás, spam, elírás). Az adatlap
   megmarad, csak az órák szabadulnak fel. Bérletes foglalásnál a levont órák
   visszakerülnek a bérletre, kivéve ha a kérésben orak: 'elveszik' áll
   (48 órán belüli lemondás). Lemondott bérletrendelésnél a feltöltés is megszűnik. */
async function torol(request, env, id) {
  const nyers = await env.FOGLALASOK.get(`fog:${id}`);
  if (!nyers) return json({ error: 'Nincs ilyen foglalás.' }, 404, request, env);

  const rekord = JSON.parse(nyers);
  for (const h of orakListaja(rekord.ora, rekord.orak)) {
    const kulcs = slotKulcs(rekord.datum, h);
    // Csak akkor töröljük, ha tényleg ehhez a foglaláshoz tartozik
    if ((await env.FOGLALASOK.get(kulcs)) === id) await env.FOGLALASOK.delete(kulcs);
  }
  if (rekord.berlet_kod) {
    const b = await request.json().catch(() => ({}));
    if (rekord.tipus === BERLET_TIPUS) await env.FOGLALASOK.delete(`berf:${rekord.berlet_kod}:${id}`);
    else if (!b || b.orak !== 'elveszik') await env.FOGLALASOK.delete(`berh:${rekord.berlet_kod}:${id}`);
  }
  rekord.allapot = 'torolve';
  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });

  return json({ ok: true }, 200, request, env);
}

/* Admin: tévesen lemondott foglalás visszaállítása. Az időpontot újra
   lefoglalja, függő állapotban (mintha most érkezett volna) — de csak akkor,
   ha időközben más nem vitte el. */
async function visszaallit(request, env, id) {
  const nyers = await env.FOGLALASOK.get(`fog:${id}`);
  if (!nyers) return json({ error: 'Nincs ilyen foglalás.' }, 404, request, env);

  const rekord = JSON.parse(nyers);
  // Az utalványnál és a bérletnél a dátum a rendelés napja, nem egy időpont — az nem "múlik el".
  if (rekord.datum < ma() && rekord.tipus !== 'Ajándékutalvány' && rekord.tipus !== BERLET_TIPUS) {
    return json({ error: 'A foglalás napja már elmúlt, nincs mit visszaállítani.' }, 400, request, env);
  }

  const orak = orakListaja(rekord.ora, rekord.orak);
  for (const h of orak) {
    const foglalo = await env.FOGLALASOK.get(slotKulcs(rekord.datum, h));
    if (foglalo && foglalo !== id) {
      return json({
        error: 'Az időpontot időközben más lefoglalta, ezért nem állítható vissza.',
        utkozes: true,
      }, 409, request, env);
    }
  }

  if (rekord.berlet_kod && rekord.tipus !== BERLET_TIPUS) {
    // Ha az óra a lemondáskor elveszett, még mindig le van vonva — nem kell újra fedezet.
    const levonva = await env.FOGLALASOK.get(`berh:${rekord.berlet_kod}:${id}`);
    const hibaB = levonva ? null : await berletHiba(env, rekord.berlet_kod, rekord.datum, levontOrak(rekord));
    if (hibaB) return json({ error: hibaB, berlet: true }, 422, request, env);
    await berletLevon(env, rekord);
  }
  if (rekord.berlet_aktiv) await berletFeltolt(env, rekord);

  const holdTtl = Math.max(60, Math.round(Number(env.HOLD_DAYS || 4) * 24 * 60 * 60));
  for (const h of orak) {
    await env.FOGLALASOK.put(slotKulcs(rekord.datum, h), id, { expirationTtl: holdTtl, metadata: { id } });
  }
  rekord.allapot = rekord.berlet_aktiv ? 'megerositve' : 'fuggo';
  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });

  return json({ ok: true }, 200, request, env);
}

/* Admin: átidőzítés. Az adminban módosított napra / órákra teszi át a
   foglalást: a régi órákat felszabadítja, az újakat ugyanúgy tartja, ahogy a
   régieket (véglegesített foglalásnál lejárat nélkül, függőnél a tartási
   idővel). Ha az új órák egyikét más foglalás tartja, semmi nem változik. */
async function athelyez(request, env, id) {
  const nyers = await env.FOGLALASOK.get(`fog:${id}`);
  if (!nyers) return json({ error: 'Nincs ilyen foglalás.' }, 404, request, env);
  const rekord = JSON.parse(nyers);
  if (rekord.allapot === 'torolve' || !rekord.orak) {
    return json({ error: 'Ennek a foglalásnak nincs tartott időpontja.' }, 400, request, env);
  }

  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'Hibás kérés.' }, 400, request, env);
  }
  const ora = Number(b.ora);
  const orak = Number(b.orak);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.datum) || b.datum < ma()) return json({ error: 'Hibás dátum.' }, 400, request, env);
  if (!Number.isInteger(ora) || !Number.isInteger(orak) || orak < 1 ||
      ora < MIN_HOUR || ora + orak > zaroOra(b.datum)) {
    return json({ error: 'Hibás időpont.' }, 400, request, env);
  }

  const ujOrak = orakListaja(ora, orak);
  if (await masTartja(env, b.datum, ujOrak, id)) {
    return json({ error: 'Az új időpontot más foglalás tartja.', utkozes: true }, 409, request, env);
  }

  for (const h of orakListaja(rekord.ora, rekord.orak)) {
    const kulcs = slotKulcs(rekord.datum, h);
    if ((await env.FOGLALASOK.get(kulcs)) === id) await env.FOGLALASOK.delete(kulcs);
  }
  const tartas = rekord.allapot === 'megerositve'
    ? { expiration: veglegesLejarat(b.datum) }
    : { expirationTtl: Math.max(60, Math.round(Number(env.HOLD_DAYS || 4) * 24 * 60 * 60)) };
  for (const h of ujOrak) {
    await env.FOGLALASOK.put(slotKulcs(b.datum, h), id, { ...tartas, metadata: { id } });
  }

  Object.assign(rekord, {
    datum: b.datum,
    ora,
    orak,
    idopont: `${String(ora).padStart(2, '0')}:00 – ${String(ora + orak).padStart(2, '0')}:00`,
    idotartam: `${orak} óra`,
  });
  // rövidebbre módosítva a levont órák sem lehetnek többen, mint a foglalás órái
  if (rekord.berlet_levont != null) rekord.berlet_levont = Math.min(rekord.berlet_levont, orak);
  await env.FOGLALASOK.put(`fog:${id}`, JSON.stringify(rekord), { expirationTtl: REC_TTL });
  // Bérletnél az új naphoz és hosszhoz igazodik a levonás (akár mínuszba is — ezt az admin látja).
  if (rekord.berlet_kod) await berletLevon(env, rekord);

  return json({ ok: true }, 200, request, env);
}

/* ─── Instagram ──────────────────────────────────────────────────────
   A stúdió posztjait az Instagram hivatalos API-ja adja (Instagram API with
   Instagram Login). A honlap ezt a Workert kérdezi, nem az Instagramot: így
   a látogató böngészője nem kapcsolódik a Metához (se süti, se IP-cím), és a
   token sem kerül a honlapra.

   A token 60 napig érvényes, és megújítható, amíg le nem jár. Az elsőt
   titkosként kell megadni (npx wrangler secret put IG_TOKEN); a heti
   ütemezett futás (wrangler.toml [triggers]) ezt megújítja, és a frisset a
   KV-ba teszi. Ha később új tokent adsz meg titkosként, az felülírja a
   KV-ban tárolt régit. */

const IG_API = 'https://graph.instagram.com';
const IG_MEZOK = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp';
const IG_DB = 12;                 // ennyi posztot kérünk le
const IG_FRISS = 8 * 60 * 60;     // ennyi másodpercig használjuk a tárolt listát (napi ~3 frissítés)

/* A titkos token vége — ebből tudjuk, hogy a KV-ban tárolt megújított token
   még ugyanabból a titkosból származik-e. */
const tokenUjj = t => String(t || '').slice(-12);

async function igToken(env) {
  const alap = env.IG_TOKEN || '';
  const tarolt = await env.FOGLALASOK.get('ig:token', 'json');
  if (tarolt && tarolt.token && tarolt.alap === tokenUjj(alap)) return tarolt.token;
  return alap;
}

/* Ütemezett: a token megújítása. Az Instagram csak a legalább 24 órás
   tokent újítja meg — hetente futtatva ez mindig teljesül. */
async function igTokenMegujit(env) {
  const token = await igToken(env);
  if (!token) return;
  const res = await fetch(`${IG_API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
  const v = await res.json().catch(() => ({}));
  if (!res.ok || !v.access_token) {
    console.error('Instagram-token megújítása nem sikerült:', res.status, JSON.stringify(v.error || v));
    return;
  }
  await env.FOGLALASOK.put('ig:token', JSON.stringify({
    token: v.access_token,
    alap: tokenUjj(env.IG_TOKEN),
    megujitva: new Date().toISOString(),
  }));
}

/* A posztok listája: 8 óránként legfeljebb egyszer kérdezzük az Instagramot,
   közben a KV-ban tárolt listát adjuk. Ha az Instagram nem válaszol, a
   legutóbbi tárolt lista megy ki — inkább régi posztok, mint üres sáv. */
async function igPosztok(env) {
  const tarolt = await env.FOGLALASOK.get('ig:posztok', 'json');
  if (tarolt && Date.now() - tarolt.ido < IG_FRISS * 1000) return tarolt.posztok;

  const token = await igToken(env);
  if (!token) return tarolt ? tarolt.posztok : [];
  try {
    const res = await fetch(`${IG_API}/me/media?fields=${IG_MEZOK}&limit=${IG_DB}&access_token=${encodeURIComponent(token)}`);
    const v = await res.json();
    if (!res.ok || !Array.isArray(v.data)) throw new Error(`${res.status} ${JSON.stringify(v.error || v)}`);
    const posztok = v.data.map(m => ({
      id: m.id,
      tipus: m.media_type,                            // IMAGE | VIDEO | CAROUSEL_ALBUM
      kep: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url,
      link: m.permalink,
      szoveg: String(m.caption || '').slice(0, 300),
      ido: m.timestamp,
    })).filter(m => m.kep && /^\d+$/.test(m.id));
    await env.FOGLALASOK.put('ig:posztok', JSON.stringify({ ido: Date.now(), posztok }));
    return posztok;
  } catch (err) {
    console.error('Instagram-posztok lekérése nem sikerült:', err.message || err);
    return tarolt ? tarolt.posztok : [];
  }
}

/* Nyilvános: a posztok, a képek helyén a Worker saját címével. */
async function instagram(request, env) {
  const posztok = await igPosztok(env);
  const ki = posztok.map(({ id, tipus, link, szoveg, ido }) => ({
    id, tipus, link, szoveg, ido, kep: `/api/instagram/kep/${id}?m=${IG_KEP_MERET}`,
  }));
  const res = json({ posztok: ki }, 200, request, env);
  res.headers.set('Cache-Control', 'public, max-age=600');
  return res;
}

/* Nyilvános: egy poszt képe. Az Instagram a teljes felbontást adja (egy
   képes poszt akár 4 MB), és a címe alá van írva, így kisebbet kérni sem
   lehet. Ezért a Worker egyszer lekicsinyíti (Cloudflare Images: álló 4:5,
   600×750 px, mint az Instagram profilrácsa; WebP), és a KV-ba teszi — utána onnan adja, az Instagramhoz és az
   átméretezőhöz többet nem fordul.
   Csak a tárolt listában szereplő posztot hozzuk át — így ez nem nyitott
   proxy, amivel bármit le lehetne tölteni. */
const IG_KEP_W = 600;
const IG_KEP_H = 750;
const IG_KEP_MERET = `${IG_KEP_W}x${IG_KEP_H}`;   // a kulcsban és a címben is: méretváltáskor nem a régi jön
const IG_KEP_TTL = 60 * 60 * 24 * 60;   // a lekicsinyített kép 60 napig marad meg

function kepValasz(body, tipus) {
  return new Response(body, {
    headers: { 'Content-Type': tipus || 'image/jpeg', 'Cache-Control': 'public, max-age=86400' },
  });
}

async function instagramKep(request, env, id) {
  const kulcs = `ig:kep:${IG_KEP_MERET}:${id}`;
  const tarolt = await env.FOGLALASOK.getWithMetadata(kulcs, 'arrayBuffer');
  if (tarolt.value) return kepValasz(tarolt.value, tarolt.metadata && tarolt.metadata.tipus);

  const posztok = await igPosztok(env);
  const poszt = posztok.find(p => p.id === id);
  if (!poszt) return new Response('Nincs ilyen kép.', { status: 404 });

  const res = await fetch(poszt.kep);
  if (!res.ok) return new Response('A kép nem érhető el.', { status: 502 });

  // Átméretező nélkül (vagy ha hibázik) az eredeti megy ki, de nem tároljuk el.
  if (!env.IMAGES) return kepValasz(res.body, res.headers.get('Content-Type'));
  const eredeti = await res.arrayBuffer();
  try {
    const kesz = await env.IMAGES.input(new Blob([eredeti]).stream())
      .transform({ width: IG_KEP_W, height: IG_KEP_H, fit: 'cover' })
      .output({ format: 'image/webp', quality: 80 });
    const kep = await kesz.response().arrayBuffer();
    await env.FOGLALASOK.put(kulcs, kep, { expirationTtl: IG_KEP_TTL, metadata: { tipus: 'image/webp' } });
    return kepValasz(kep, 'image/webp');
  } catch (err) {
    console.error('Instagram-kép átméretezése nem sikerült:', err.message || err);
    return kepValasz(eredeti, res.headers.get('Content-Type'));
  }
}

/* ─── Útvonalválasztás ───────────────────────────────────────────── */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ut = url.pathname.replace(/\/+$/, '');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    if (!env.FOGLALASOK) {
      return json({ error: 'A KV tároló nincs bekötve (FOGLALASOK).' }, 500, request, env);
    }

    try {
      if (ut === '/api/ping' && request.method === 'GET') {
        return json({ ok: true, ido: new Date().toISOString() }, 200, request, env);
      }
      if (ut === '/api/foglalt' && request.method === 'GET') {
        return foglaltLista(request, env);
      }
      if (ut === '/api/foglalas' && request.method === 'POST') {
        return ujFoglalas(request, env);
      }
      if (ut === '/api/utalvany' && request.method === 'POST') {
        return ujUtalvany(request, env);
      }
      if (ut === '/api/berlet' && request.method === 'POST') {
        return berletLekerdez(request, env);
      }
      if (ut === '/api/berlet-rendeles' && request.method === 'POST') {
        return ujBerletRendeles(request, env);
      }
      if (ut === '/api/instagram' && request.method === 'GET') {
        return instagram(request, env);
      }
      const ig = ut.match(/^\/api\/instagram\/kep\/(\d+)$/);
      if (ig && request.method === 'GET') {
        return instagramKep(request, env, ig[1]);
      }

      // Innentől admin jogosultság kell
      const adminUt = /^\/api\/(foglalasok$|berletek$|berlet\/(aktival|adatok)$|foglalas\/[^/]+\/(megerosit|torol|visszaallit|athelyez)$)/.test(ut);
      if (adminUt && !adminE(request, env)) {
        return json({ error: 'Nincs jogosultság.' }, 401, request, env);
      }

      if (ut === '/api/foglalasok' && request.method === 'GET') {
        return foglalasok(request, env);
      }
      if (ut === '/api/berletek' && request.method === 'GET') {
        return berletek(request, env);
      }
      if (ut === '/api/berlet/adatok' && request.method === 'POST') {
        return berletAdatok(request, env);
      }
      if (ut === '/api/berlet/aktival' && request.method === 'POST') {
        return berletAktival(request, env);
      }
      const m = ut.match(/^\/api\/foglalas\/([^/]+)\/(megerosit|torol|visszaallit|athelyez)$/);
      if (m && request.method === 'POST') {
        if (m[2] === 'megerosit')   return megerosit(request, env, m[1]);
        if (m[2] === 'visszaallit') return visszaallit(request, env, m[1]);
        if (m[2] === 'athelyez')    return athelyez(request, env, m[1]);
        return torol(request, env, m[1]);
      }

      return json({ error: 'Ismeretlen végpont.' }, 404, request, env);
    } catch (err) {
      // A részletek a Cloudflare naplójába mennek (npx wrangler tail), nem a
      // válaszba — a belső hibaüzenet ne szivárogjon ki a hívónak.
      console.error('Worker hiba:', err && err.stack ? err.stack : err);
      return json({ error: 'Szerverhiba.' }, 500, request, env);
    }
  },

  /* Heti ütemezett futás (wrangler.toml [triggers]): az Instagram-token
     megújítása, mielőtt a 60 napos érvényessége lejárna. */
  async scheduled(event, env, ctx) {
    if (env.FOGLALASOK) ctx.waitUntil(igTokenMegujit(env));
  },
};
