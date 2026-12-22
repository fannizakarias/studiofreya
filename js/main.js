/* ═══════════════════════════════════════════════════════════════════
   Studio Freya — főscript
   ═══════════════════════════════════════════════════════════════════ */

/* ─── Év a láblécben ──────────────────────────────────────────── */
document.getElementById('year').textContent = new Date().getFullYear();

/* ─── Időszakos közlemények ───────────────────────────────────── */
/* A data-eddig napja után magától eltűnik, a data-mettol napján magától megjelenik —
   nem kell emlékezni a levételére. Így vált át az árlista és a feltételek szövege is. */
const maiNap = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Budapest' });
document.querySelectorAll('[data-eddig]').forEach(el => {
  if (maiNap() > el.dataset.eddig) el.remove();
});
document.querySelectorAll('[data-mettol]').forEach(el => {
  if (maiNap() >= el.dataset.mettol) el.hidden = false;
  else el.remove();
});

/* ─── Árlista ─────────────────────────────────────────────────── */
/* A foglalás LEADÁSÁNAK napja szerint (nem a foglalt napé szerint). Újabb árlista a lista
   elejére kerül; ugyanez van a worker/src/index.js-ben és a js/admin.js-ben. A kiírt
   szövegeket az index.html data-eddig / data-mettol részei váltják. */
const ARLISTAK = [
  { tol: '2027-01-01', elsoOra: 13000, tovabbiOra: 11000,
    csomagok: { 'Kis csomag': 30000, 'Közepes csomag': 50000, 'Nagy csomag': 70000 } },
  { tol: '0000-00-00', elsoOra: 10000, tovabbiOra: 8000,
    csomagok: { 'Kis csomag': 25000, 'Közepes csomag': 45000, 'Nagy csomag': 65000 } },
];
const aktualisArlista = () => ARLISTAK.find(a => a.tol <= maiNap());
const ARLISTA = aktualisArlista();   // amivel az oldal betöltődött — a látogató ezt az árat látja

/* ─── Stúdióbérlet ────────────────────────────────────────────── */
const BERLET = { ar: 55000, ora: 5, tol: '2026-12-20', elsoEv: 2027 };   // worker/src/index.js BERLET-tel egyezik
/* Melyik évre vehető ma bérlet: az idei évre, decemberben a következőre is. */
function berletEvek() {
  const [ev, ho] = maiNap().split('-').map(Number);
  if (maiNap() < BERLET.tol) return [];
  return (ho === 12 ? [ev, ev + 1] : [ev]).filter(e => e >= BERLET.elsoEv);
}
// ha a hero összes közleménye lejárt, a sávjuk se maradjon ott üresen
document.querySelectorAll('.hero-notices').forEach(sav => {
  if (!sav.querySelector('.hero-notice')) sav.remove();
});

/* ─── Hero diavetítés ───────────────────────────────────────────
   A képek két csoportja a két lehetőséghez tartozik (data-kepek). Magától lapoz, és mindig
   az a felirat világos, amelyiknek a képe látszik; egérrel vagy fókusszal a felirat választ képet. */
(() => {
  const slides  = [...document.querySelectorAll('.hero-slide')];
  const choices = [...document.querySelectorAll('.hero-choice')];
  if (slides.length < 2) return;
  // a lusta betöltésű képek előtöltése, hogy váltáskor ne villanjon
  slides.forEach(sl => sl.querySelectorAll('img').forEach(img => { if (img.offsetParent) img.loading = 'eager'; }));
  let i = 0, tart = false;
  const mutat = n => {
    slides[i].classList.remove('is-active');
    i = n;
    slides[i].classList.add('is-active');
    choices.forEach(c => c.classList.toggle('is-active', c.dataset.kepek === slides[i].dataset.kepek));
  };
  choices.forEach(c => {
    const be = () => {
      tart = true;
      if (slides[i].dataset.kepek !== c.dataset.kepek) mutat(slides.findIndex(sl => sl.dataset.kepek === c.dataset.kepek));
    };
    const ki = () => { tart = false; };
    c.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') be(); });
    c.addEventListener('pointerleave', ki);
    c.addEventListener('focus', be);
    c.addEventListener('blur', ki);
  });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setInterval(() => {
    if (!document.hidden && !tart) mutat((i + 1) % slides.length);
  }, 6500);
})();


/* ─── Horgonyra görgetés telefonon ─────────────────────────────
   A böngésző saját animált görgetése hosszú távon „ugrik”: közben a telefon címsora
   be- és kicsúszik, a lusta képek betöltődnek, és a célpont elmozdul. Ezért telefonon
   magunk animálunk: minden képkockán újraszámoljuk a célt, így pontosan oda érkezünk. */
const mobilNezet = () => window.matchMedia('(max-width: 640px)').matches;
let gorgetesId = 0;
function gorgessIde(el, eltolas) {
  const off = eltolas ?? (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
  const cel = () => el.getBoundingClientRect().top + window.scrollY - off;
  const kezdet = window.scrollY;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo({ top: cel(), behavior: 'instant' });
    return;
  }
  const id = ++gorgetesId;
  const idotartam = Math.min(900, 350 + Math.abs(cel() - kezdet) * 0.04);
  const t0 = performance.now();
  const megszakit = () => { gorgetesId++; };   // ha a látogató közben hozzáér, átadjuk neki az irányítást
  window.addEventListener('touchstart', megszakit, { once: true, passive: true });
  (function kocka(most) {
    if (id !== gorgetesId) return;
    const t = Math.min(1, (most - t0) / idotartam);
    const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // lassú indulás és érkezés
    window.scrollTo({ top: kezdet + (cel() - kezdet) * e, behavior: 'instant' });
    if (t < 1) requestAnimationFrame(kocka);
    else window.removeEventListener('touchstart', megszakit);
  })(t0);
}
// minden belső, szakaszra mutató hivatkozás (menü, gombok, közlemények) ezt használja; a saját kezelővel rendelkezők kimaradnak
document.addEventListener('click', e => {
  if (e.defaultPrevented || !mobilNezet()) return;
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.getAttribute('href') === '#') return;
  const el = document.querySelector(a.getAttribute('href'));
  if (!el || el.tagName !== 'SECTION') return;
  e.preventDefault();
  gorgessIde(el);
  history.replaceState(null, '', a.getAttribute('href'));
});

/* ─── „Görgess lejjebb”: a hero utáni első szakaszhoz görget
   (a karácsonyi sáv idővel eltűnik, ezért nem fix horgonyra) ─── */
document.querySelector('.hero-scroll')?.addEventListener('click', e => {
  const next = document.querySelector('.hero')?.nextElementSibling;
  if (!next) return;
  e.preventDefault();
  if (mobilNezet()) gorgessIde(next);
  else next.scrollIntoView({ behavior: 'smooth' });
});

/* ─── Fejléc árnyék görgetéskor ──────────────────────────────── */
const header = document.querySelector('.site-header');
/* A hero felett nincs fejléc (a nagy logó a hero közepén van);
   amikor a hero nagyrészt kifutott, a fejléc becsúszik felülről. */
const hero = document.querySelector('.hero');
let scrollThreshold = hero ? hero.offsetHeight * 0.8 : 24;
window.addEventListener('resize', () => {
  scrollThreshold = hero ? hero.offsetHeight * 0.8 : 24;
}, { passive: true });
window.addEventListener('scroll', () => {
  if (!navLinks.classList.contains('open')) {
    header.classList.toggle('scrolled', window.scrollY > scrollThreshold);
  }
}, { passive: true });

/* ─── Mobil navigáció ─────────────────────────────────────────── */
const toggle   = document.querySelector('.nav-toggle');
const navLinks = document.querySelector('.nav-links');
/* nyitott menünél a gomb X-re vált (CSS), és a háttér nem görög a menü alatt */
function setMenu(open) {
  navLinks.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', open);
  toggle.setAttribute('aria-label', open ? 'Menü bezárása' : 'Menü megnyitása');
  document.body.style.overflow = open ? 'hidden' : '';
  if (open) header.classList.add('scrolled');
  else header.classList.toggle('scrolled', window.scrollY > scrollThreshold);
}
toggle.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
// a menü linkjei és a fejléc „Foglalás” gombja bezárják a menüt
document.querySelectorAll('.nav-links a, .nav-cta').forEach(link => {
  link.addEventListener('click', () => { if (navLinks.classList.contains('open')) setMenu(false); });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && navLinks.classList.contains('open')) { setMenu(false); toggle.focus(); }
});

/* A menüben aláhúzva látszik, melyik részénél jár a látogató (a képernyő közepén lévő szakasz) */
(() => {
  const linkek = [...document.querySelectorAll('.nav-links a[href^="#"]')];
  const szakaszok = linkek.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if (!('IntersectionObserver' in window) || !szakaszok.length) return;
  const io = new IntersectionObserver(bejegyzesek => {
    bejegyzesek.forEach(b => {
      if (!b.isIntersecting) return;
      linkek.forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + b.target.id));
    });
  }, { rootMargin: '-45% 0px -54% 0px' });
  szakaszok.forEach(sz => io.observe(sz));
})();

/* Ujjal húzás balra/jobbra: cb(1) a következő, cb(-1) az előző képre.
   A függőleges görgetést nem zavarja (touch-action: pan-y a CSS-ben). */
function onSwipe(el, cb) {
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', e => {
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) cb(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* Léptető nyilak a képlapozókra: így telefonon és gépen is egyértelmű, hogy több kép van. */
function addCarouselArrows(container, step) {
  [['prev', -1, '15 6 9 12 15 18'], ['next', 1, '9 6 15 12 9 18']].forEach(([name, dir, points]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `car-arrow car-arrow--${name}`;
    b.setAttribute('aria-label', dir < 0 ? 'Előző kép' : 'Következő kép');
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="${points}"/></svg>`;
    b.addEventListener('click', e => { e.stopPropagation(); step(dir); });
    container.appendChild(b);
  });
}

/* ─── Termek ───────────────────────────────────────────────────
   Az oldalon balra a három név, jobbra egy nagy kép: rámutatáskor a kép vált. Kattintásra teljes képernyőn
   nyílik a terem galériája; gépen vízszintes képsor lapozóval, telefonon egymás alatt a képek.
   A cím #terem-sol alakú lesz, így a böngésző vissza gombja is bezárja. */
const teremNezet = (() => {
  const nezet   = document.getElementById('terem-nezet');
  const nevek   = [...document.querySelectorAll('.termek-nev')];
  const hatter  = [...document.querySelectorAll('.termek-hatter')];
  const fulek   = [...nezet.querySelectorAll('.terem-ful')];
  const sorok   = [...nezet.querySelectorAll('.terem-sor')];
  const fejlec  = nezet.querySelector('.terem-fejlec');
  const zarGomb = document.getElementById('terem-zar');
  const jelol   = (lista, id) => lista.forEach(e => e.classList.toggle('is-active', e.dataset.terem === id));

  const elonezet = id => { jelol(nevek, id); jelol(hatter, id); };
  nevek.forEach(b => {
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') elonezet(b.dataset.terem); });
    b.addEventListener('focus', () => elonezet(b.dataset.terem));
    b.addEventListener('click', () => nyit(b.dataset.terem, b));
  });

  // a nagy képre kattintva is az éppen látszó terem nyílik
  document.querySelector('.termek-hatterek').addEventListener('click', () => {
    const b = nevek.find(n => n.classList.contains('is-active'));
    nyit(b.dataset.terem, b);
  });

  /* lapozó: egy képet lép, köztük a számláló */
  const lapozo = document.createElement('div');
  lapozo.className = 'room-lapozo';
  fejlec.insertBefore(lapozo, zarGomb);
  let sor = null, honnan = null, sajatLepes = false, mentettY = 0;
  const kepek  = () => [...sor.querySelectorAll('.room-shot')];
  const balra  = k => k.offsetLeft - kepek()[0].offsetLeft;
  /* a (legalább nagyrészt) látszó képek sorszáma: „1–2” */
  const latszik = () => {
    const x = sor.scrollLeft, v = x + sor.clientWidth, l = kepek();
    const be = l.map((k, i) => [i + 1, (Math.min(v, balra(k) + k.offsetWidth) - Math.max(x, balra(k))) / k.offsetWidth])
      .filter(([, r]) => r > .6).map(([n]) => n);
    return be.length > 1 ? `${be[0]}–${be[be.length - 1]}` : String(be[0] || 1);
  };
  const lep = dir => {
    const l = kepek(), x = sor.scrollLeft;
    const cel = dir > 0 ? l.find(k => balra(k) > x + 2) : l.filter(k => balra(k) < x - 2).pop();
    if (cel) sor.scrollTo({ left: balra(cel) });
  };
  addCarouselArrows(lapozo, lep);
  const [prev, next] = lapozo.querySelectorAll('.car-arrow');
  const szam = document.createElement('span');
  szam.className = 'room-szamlalo';
  prev.after(szam);
  const frissit = () => {
    if (!sor) return;
    lapozo.hidden = sor.scrollWidth <= sor.clientWidth + 2;
    szam.textContent = `${latszik()} / ${kepek().length}`;
    prev.disabled = sor.scrollLeft <= 2;
    next.disabled = sor.scrollLeft + sor.clientWidth >= sor.scrollWidth - 2;
  };
  sorok.forEach(s => s.addEventListener('scroll', frissit, { passive: true }));
  window.addEventListener('resize', frissit);

  const cim = id => location.pathname + location.search + (id ? `#terem-${id}` : '');
  const mutat = id => {
    sorok.forEach(s => { s.hidden = s.dataset.terem !== id; });
    sor = sorok.find(s => s.dataset.terem === id);
    sor.scrollTo({ left: 0, behavior: 'instant' });
    nezet.scrollTo({ top: 0, behavior: 'instant' });
    jelol(fulek, id);
    fulek.forEach(f => f.setAttribute('aria-pressed', String(f.dataset.terem === id)));
    frissit();
  };
  /* a nyitott nézet mögött az oldal nem görgethető és nem fókuszálható */
  const hatterbe = be => {
    document.body.style.overflow = be ? 'hidden' : '';
    [...document.body.children].forEach(e => {
      if (e !== nezet && e.id !== 'studio-lightbox' && e.tagName !== 'SCRIPT') e.inert = be;
    });
  };
  function nyit(id, gomb) {
    honnan = gomb || null;
    /* iPhone-on a body overflow: hidden nem állítja meg a háttér görgetését: ha a nézet
       aljáról tovább húzzák, alatta lecsúszik az oldal. Ezért megjegyezzük a helyet. */
    if (nezet.hidden) mentettY = window.scrollY;
    nezet.hidden = false;
    hatterbe(true);
    mutat(id);
    zarGomb.focus({ preventScroll: true });
    if (gomb) { history.pushState({ terem: id }, '', cim(id)); sajatLepes = true; }
  }
  const csuk = () => {
    if (nezet.hidden) return;
    nezet.hidden = true;
    hatterbe(false);
    sajatLepes = false;
    window.scrollTo({ top: mentettY, behavior: 'instant' });   // oda vissza, ahonnan megnyitották
    honnan?.focus({ preventScroll: true });
  };
  const bezar = () => {
    if (nezet.hidden) return;
    if (sajatLepes) history.back();           // a popstate csukja be
    else { history.replaceState(null, '', cim('')); csuk(); }
  };
  fulek.forEach(f => f.addEventListener('click', () => {
    mutat(f.dataset.terem);
    history.replaceState({ terem: f.dataset.terem }, '', cim(f.dataset.terem));
  }));
  zarGomb.addEventListener('click', bezar);
  const cimbol = () => {
    const id = (location.hash.match(/^#terem-(sol|mani|saga)$/) || [])[1];
    if (!id) csuk();
    else if (nezet.hidden) nyit(id);
    else mutat(id);
  };
  window.addEventListener('popstate', cimbol);
  cimbol();
  document.addEventListener('keydown', e => {
    if (nezet.hidden || !document.getElementById('studio-lightbox').hidden) return;
    if (e.key === 'Escape') bezar();
    if (e.key === 'ArrowRight') lep(1);
    if (e.key === 'ArrowLeft') lep(-1);
  }, true);
  return { bezar };
})();

/* ═══════════════════════════════════════════════════════════════════
   IDŐPONTOK — a data/schedule.json fájlból töltődnek be.
   Az admin eszközzel szerkeszted, majd GitHubra tolod fel.
   ═══════════════════════════════════════════════════════════════════ */

let SZABAD  = {};
let FOGLALT = {};
/* Napok, amikor az adminban kikapcsolták a stúdiófotózást — ezeken csak
   stúdióbérlés foglalható. */
let FOTOZAS_NELKUL = new Set();
/* Napon belüli órák, amikor Fanni nem ér rá: { dátum: [órák] }. Ezekben az
   órákban nem kezdődhet és nem is tarthat stúdiófotózás. */
let FOTOZAS_NELKUL_ORAK = {};

/* A foglalási Worker címe. A schedule.json csak azt tudja, mi volt foglalt a
   legutóbbi közzétételkor; a Worker azt tudja, mi foglalt *most*. Ha üresen
   hagyod, vagy a Worker nem elérhető, az oldal a schedule.json alapján
   működik tovább — ugyanúgy, mint korábban. */
const WORKER_URL = 'https://studiofreya-foglalas.fanni-zakarias.workers.dev';

// schedule.json betöltése — no-cache hogy mindig a friss verziót kapjuk
fetch('data/schedule.json', { cache: 'no-store' })
  .then(r => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  })
  .then(data => {
    SZABAD  = data.szabad  || {};
    FOGLALT = data.foglalt || {};
    FOTOZAS_NELKUL = new Set(data.fotozas_nelkul || []);
    FOTOZAS_NELKUL_ORAK = data.fotozas_nelkul_orak || {};
    jumpToEarliestAvailable();
    renderCalendar();
    if (st.dateStr) renderSlots();
    frissitFoglaltsagot();   // az azóta érkezett foglalások ráolvasztása
  })
  .catch(() => {
    // Nincs elérhető fájl — üres naptár marad
  });

/* Az élő foglaltság lekérése a Workertől és ráolvasztása a schedule.json-ra.
   Csak hozzáad: amit a schedule.json foglaltnak jelöl, az foglalt marad. */
async function frissitFoglaltsagot() {
  if (!WORKER_URL) return;
  try {
    const r = await fetch(`${WORKER_URL}/api/foglalt`, { cache: 'no-store' });
    if (!r.ok) return;
    const elo = await r.json();
    for (const [datum, orak] of Object.entries(elo)) {
      FOGLALT[datum] = [...new Set([...(FOGLALT[datum] || []), ...orak])];
    }
    renderCalendar();
    if (st.dateStr) renderSlots();
  } catch {
    // Nincs kapcsolat — marad a schedule.json szerinti állapot
  }
}

/* ─── A stúdió Instagram-posztjai ─────────────────────────────────────
   A Worker kéri le őket az Instagramtól, a képeket is ő hozza át — így a
   látogató böngészője nem kapcsolódik a Metához. Ha nincs poszt vagy a
   Worker nem válaszol, a sáv rejtve marad. */
const INSTA_DB = 6;

async function betoltInstagram() {
  const doboz = document.getElementById('insta');
  if (!WORKER_URL || !doboz) return;
  try {
    const r = await fetch(`${WORKER_URL}/api/instagram`);
    if (!r.ok) return;
    const { posztok } = await r.json();
    if (!Array.isArray(posztok) || !posztok.length) return;

    const grid = document.getElementById('insta-grid');
    posztok.slice(0, INSTA_DB).forEach(p => {
      const li  = document.createElement('li');
      const a   = document.createElement('a');
      const img = document.createElement('img');
      a.href = p.link;
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'insta-poszt';
      img.src = `${WORKER_URL}${p.kep}`;
      img.alt = (p.szoveg || '').split('\n')[0].slice(0, 120) || 'Instagram-poszt';
      img.loading = 'lazy';
      a.appendChild(img);
      if (p.tipus === 'VIDEO') {
        a.insertAdjacentHTML('beforeend', '<svg class="insta-jel" viewBox="0 0 24 24" aria-hidden="true"><polygon points="8 5 19 12 8 19"/></svg>');
      } else if (p.tipus === 'CAROUSEL_ALBUM') {
        a.insertAdjacentHTML('beforeend', '<svg class="insta-jel" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="13" height="13" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/></svg>');
      }
      li.appendChild(a);
      grid.appendChild(li);
    });
    doboz.hidden = false;
  } catch {
    // Nincs kapcsolat — a sáv rejtve marad
  }
}
betoltInstagram();

/* ═══════════════════════════════════════════════════════════════════
   BELSŐ LOGIKA — ezt nem kell szerkeszteni
   ═══════════════════════════════════════════════════════════════════ */

const HONAPOK = [
  'Január','Február','Március','Április','Május','Június',
  'Július','Augusztus','Szeptember','Október','November','December',
];

// 0=Va, 1=Hé, 2=Ke, 3=Sze, 4=Cs, 5=Pé, 6=Szo
/* Stúdió módban nincs fix nap-lista: azt a naptár (schedule.json) dönti el,
   így az adminban kézzel megnyitott kedd/csütörtök is foglalhatóvá válik.
   Amelyik napra nincs meghirdetett óra, az magától zártnak látszik.
   Fanni módban marad a fix hétvégi korlát — az az ő elérhetősége. */
const FANNI_DAYS   = new Set([0, 6]);            // Va, Szo

function napEngedelyezett(date) {
  if (!st.withFanni) return true;
  return FANNI_DAYS.has(date.getDay()) && !FOTOZAS_NELKUL.has(toDateStr(date));
}
const MIN_HOUR = 8;
const MAX_HOUR = 18;
/* Karácsonyi hosszabbított nyitvatartás: ebben az időszakban este 20:00-ig
   lehet foglalni. Ugyanez a worker/src/index.js-ben és a js/admin.js-ben. */
const KESOI_ZARAS = { tol: '2026-11-14', ig: '2026-12-31', ora: 20 };
function zaroOra(dateStr) {
  return dateStr >= KESOI_ZARAS.tol && dateStr <= KESOI_ZARAS.ig ? KESOI_ZARAS.ora : MAX_HOUR;
}

const st = {
  withFanni: false,
  utalvany: false,  // ajándékutalvány: csomag van, időpont nincs — a csomag után rögtön az adatlap jön
  berletVetel: null, // bérletrendelés: 'uj' | 'feltoltes' | '' (még nem választott); null = nem ebben a módban vagyunk
  berlet:  null,    // megadott bérletkód: { kod, evek: { '2027': { osszes, maradt } } }
  hours:   null,
  price:   null,
  label:   null,
  desc:    null,    // csomag leírás (Fanni módban)
  date:    null,
  dateStr: null,
  hour:    null,
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
};

/* ═══════════════════════════════════════════════════════════════════
   FOGLALÁS MENETE
   A #bk-widget attribútumai döntik el, mi látszik (a CSS-ben):
   · data-step="pick"  — kiválasztás: a típus (Stúdióbérlés / Stúdiófotózás) mindig ott marad,
                          a naptár és az időpontok csak a típus (és Fanninál a csomag) kiválasztása után nyílnak le
   · data-step="form"  — az időpont kiválasztása után a kiválasztós rész eltűnik, csak az adatok kitöltése marad
   · data-chosen       — a látogató már választott típust
   · data-ready        — a naptár már megnyitható (stúdiónál a típus után, Fanninál a csomag után)
   · data-day          — van kiválasztott nap (telefonon ekkor a naptár helyett az időpontok látszanak)
   ═══════════════════════════════════════════════════════════════════ */
const bkWidget  = document.getElementById('bk-widget');
const bkSummary = document.getElementById('bk-summary');
const bkTitle   = document.getElementById('bk-step-title');
const bkNextBar = document.getElementById('bk-next-bar');
const bkNextBtn = document.getElementById('bk-next-btn');
const kompakt   = () => window.matchMedia('(max-width: 640px)').matches;

/* rendelés: előre fizetett termék (utalvány, bérlet) — nincs hozzá időpont */
const rendeles = () => st.utalvany || st.berletVetel !== null;
const bkKesz = () => !!bkWidget.dataset.chosen && !rendeles() && (!st.withFanni || st.hours !== null);
const csomagos = () => st.withFanni || rendeles();
/* stúdióbérlés megadott bérletkóddal */
const berlettel = () => !!st.berlet && !csomagos();
/* A bérletesek adatait a Worker a kódhoz menti: feltöltéskor és bérletes foglaláskor nem kérjük be újra. */
/* A név, e-mail, telefon a bérletből jön: bérlettel foglalva, bérlettel fizetve vagy feltöltéskor nem kérjük. */
const mentettAdattal = () => berlettel() || berletFizetes() || st.berletVetel === 'feltoltes';
/* a kiválasztott nap évére hány óra maradt a bérleten */
const berletMaradt = () => Math.max(0, (st.berlet?.evek[(st.dateStr || '').slice(0, 4)] || { maradt: 0 }).maradt);
/* Ha a foglalás hosszabb, mint ami a bérleten maradt, a többi óra a további óra díjával fizetendő. */
const pluszOrak = () => berlettel() && st.hours ? Math.max(0, st.hours - berletMaradt()) : 0;
const ft = n => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')} Ft`;   // 8 000 Ft, nem törő szóközzel
/* a kijelölt bérlés díja kiírva: forintban, vagy bérlettel órákban */
const arSzoveg = () => !berlettel() ? ft(st.price)
  : pluszOrak() ? `${st.hours - pluszOrak()} óra bérletből + ${ft(st.price)}` : 'bérletből';

/* az állapotot (st) átvezeti a widget attribútumaira */
function bkFrissit() {
  bkWidget.toggleAttribute('data-ready', bkKesz());
  bkWidget.toggleAttribute('data-day', st.dateStr !== null);
}

/* gördítés, ha a megnyílt rész a képernyő alsó felébe esik — animálva, de minden képkockán újraszámolva (lásd gorgessIde) */
function bkMutasd(el) {
  if (!el || el.offsetParent === null) return;
  const top = el.getBoundingClientRect().top;
  if (top > window.innerHeight * 0.6) gorgessIde(el, Math.round(window.innerHeight * 0.38));   // a típus még látszik fölötte
}

/* összegző sorok az adatlap fölött: a választott típus és időpont; stúdióbérlésnél az időtartam +/− gombokkal módosítható */
function summaryRows() {
  const nap = st.date ? st.date.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'long' }) : '';
  const rows = [{
    k: 'Típus',
    v: st.berletVetel !== null ? 'Stúdióbérlet' : st.utalvany ? 'Ajándékutalvány' : st.withFanni ? 'Stúdiófotózás' : 'Stúdióbérlés',
    s: csomagos() && st.label ? `${st.label} · ${st.price.toLocaleString('hu-HU')} Ft` : '',
  }];
  if (st.hour !== null) {
    const hosszabbithato = !st.withFanni && !(berlettel() && berletMaradt() < 1) && (getSzabadOrak(st.dateStr, 1)
      .find(x => x.hour === st.hour + st.hours) || { taken: true }).taken === false;
    rows.push({
      k: 'Időpont',
      v: `${nap} · ${fmtHour(st.hour, st.hours || 1)}`,
      s: st.withFanni ? '' : `${st.hours} óra · ${arSzoveg()}`,
      stepper: !st.withFanni ? { le: st.hours > 1, fel: hosszabbithato } : null,
    });
  }
  return rows;
}

function renderSummary() {
  bkSummary.innerHTML = '';
  if (bkWidget.dataset.step !== 'form') { bkSummary.hidden = true; return; }
  summaryRows().forEach(r => {
    const row = document.createElement('div');
    row.className = 'bk-sum-row';
    row.innerHTML = `
      <span class="bk-sum-k">${r.k}</span>
      <span class="bk-sum-text">
        <span class="bk-sum-v">${r.v}</span>
        ${r.s || r.stepper ? `<span class="bk-sum-s">${r.s}${r.stepper ? `
          <span class="bk-dur">
            <button type="button" data-d="-1" aria-label="Egy órával rövidebb"${r.stepper.le ? '' : ' disabled'}>−</button>
            <button type="button" data-d="1" aria-label="Egy órával hosszabb"${r.stepper.fel ? '' : ' disabled'}>+</button>
          </span>` : ''}</span>` : ''}
      </span>`;
    bkSummary.appendChild(row);
  });
  bkSummary.hidden = !bkSummary.children.length;
}

/* stúdióbérlés időtartama az adatlapon: +1 óra csak akkor, ha a következő óra szabad */
bkSummary.addEventListener('click', e => {
  const b = e.target.closest('.bk-dur button');
  if (!b || b.disabled || st.withFanni || st.hour === null) return;
  const d = Number(b.dataset.d);
  if (d > 0) {
    const kov = getSzabadOrak(st.dateStr, 1).find(x => x.hour === st.hour + st.hours);
    if (!kov || kov.taken || (berlettel() && berletMaradt() < 1)) return;
  }
  if (st.hours + d < 1) return;
  st.hours += d;
  st.price = calcStudioPrice(st.hours);
  st.label = `${st.hours} óra · ${arSzoveg()}`;
  showFormPanel();
  renderSlots();
  renderSummary();
});

/* stúdióbérlésnél az időpont kijelölése után még lehet több órára bővíteni — az adatlapra a „Tovább” gombbal lépünk */
function updateNextBtn() {
  const show = !st.withFanni && st.hour !== null && bkWidget.dataset.step === 'pick';
  bkNextBar.hidden = !show;
  if (!show) return;
  const keves = berlettel() && berletMaradt() < 1;
  bkNextBtn.disabled = keves;
  bkNextBtn.textContent = keves
    ? `A bérleteden a ${st.dateStr.slice(0, 4)}. évre nem maradt óra`
    : `Tovább · ${st.hours} óra · ${arSzoveg()}`;
}
bkNextBtn.addEventListener('click', () => { showFormPanel(); setStep('form'); });

function setStep(step, scroll = true) {
  const valtott = bkWidget.dataset.step !== step;
  bkWidget.dataset.step = step;
  bkFrissit();
  bkTitle.innerHTML = step === 'pick'
    ? '<span class="bk-step-t">Mit szeretnél?</span>'
    : step === 'form'
      ? `<span class="bk-step-t">${st.berletVetel === 'feltoltes' ? 'Add meg a bérleted kódját' : berlettel() ? 'Foglalás a bérleteddel' : 'Add meg az adataidat'}</span>`
        + '<button type="button" class="bk-back"><span aria-hidden="true">←</span> Vissza</button>'
      : '';
  renderSummary();
  updateNextBtn();
  if (!valtott) return;   // ugyanazon a lépésen belül nincs görgetés és animáció

  /* Ha a foglalás teteje kikerült a látómezőből, azonnal (nem animálva) a tetejére ugrunk. A html-en
     `scroll-behavior: smooth` van: egy animált görgetés a közben összezsugorodó oldalon „úszkálna”,
     ezért itt kifejezetten `instant`. Ha a teteje látszik, a tartalom a helyén cserélődik. */
  if (scroll) {
    const off = parseFloat(getComputedStyle(bkWidget).scrollMarginTop) || 88;
    const top = bkWidget.getBoundingClientRect().top;
    if (top < off - 4 || top > window.innerHeight * 0.45) {
      window.scrollTo({ top: window.scrollY + top - off, behavior: 'instant' });
    }
  }
  // az új rész halványan úszik be, így a tartalomcsere nem érződik ugrásnak
  bkWidget.classList.remove('bk-step-anim');
  void bkWidget.offsetWidth;
  bkWidget.classList.add('bk-step-anim');
}

/* „Vissza”: az adatlapról vissza a kiválasztáshoz; a kiválasztott nap és időpont megmarad */
/* A naptárhoz görgetünk (nem a foglalás tetejére), hogy rögtön lehessen másik napot vagy órát választani. */
bkTitle.addEventListener('click', e => {
  if (!e.target.closest('.bk-back')) return;
  setStep('pick', false);
  const main = document.querySelector('.bk-main');
  const off = parseFloat(getComputedStyle(bkWidget).scrollMarginTop) || 88;
  window.scrollTo({ top: window.scrollY + main.getBoundingClientRect().top - off, behavior: 'instant' });
});

function jumpToEarliestAvailable() {
  const today   = new Date(); today.setHours(0,0,0,0);
  const hours   = st.hours || 1;

  const earliest = Object.keys(SZABAD)
    .map(ds => new Date(ds))
    .filter(d => d > today && napEngedelyezett(d) && hasAvail(toDateStr(d), hours))
    .sort((a, b) => a - b)[0];

  if (earliest) {
    st.calYear  = earliest.getFullYear();
    st.calMonth = earliest.getMonth();
  }
}

function pad(n)      { return String(n).padStart(2, '0'); }
function toDateStr(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtHour(h, len) {
  return `${pad(h)}:00 – ${pad(h + len)}:00`;
}
function fmtDateHU(d) {
  return d.toLocaleDateString('hu-HU', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  });
}

/* ── Stúdió ár számítás ───────────────────────────────────────── */
function calcStudioPrice(hours) {
  /* a bérlet óráit már kifizették; a bérleten felüli órák a további óra díjával számítanak */
  if (berlettel()) return Math.max(0, hours - berletMaradt()) * ARLISTA.tovabbiOra;
  return ARLISTA.elsoOra + (hours - 1) * ARLISTA.tovabbiOra;
}

/* ── Karácsonyi időpontok nyitása ─────────────────────────────────
   A november–decemberi napok szeptember 1-jén nyílnak meg, bérletkóddal már
   augusztus 1-jén (2027-től minden évben). Addig a naptár zártnak mutatja őket,
   akkor is, ha az adminban már közzétették. A szabályt a Worker is betartatja
   (worker/src/index.js KARACSONY_NYITAS). */
const KARACSONY_NYITAS = { elsoEv: 2027, tol: '11-01', berleteseknek: '08-01', mindenkinek: '09-01' };
function karacsonyZarva(dateStr) {
  const k = KARACSONY_NYITAS, ev = dateStr.slice(0, 4), ma = maiNap();
  if (Number(ev) < k.elsoEv || dateStr < `${ev}-${k.tol}`) return false;
  return ma < `${ev}-${berlettel() ? k.berleteseknek : k.mindenkinek}`;
}

/* ── Szabad órák egy napra + időtartamra ──────────────────────── */
function getSzabadOrak(dateStr, hours) {
  if (karacsonyZarva(dateStr)) return [];
  const szabad  = (SZABAD[dateStr]  || [])
    .filter(h => h >= MIN_HOUR && h + hours <= zaroOra(dateStr))
    .slice().sort((a,b) => a-b);
  // Fanni módban azok az órák, amikor Fanni nem ér rá, foglaltnak látszanak
  const foglalt = (FOGLALT[dateStr] || [])
    .concat(st.withFanni ? (FOTOZAS_NELKUL_ORAK[dateStr] || []) : []);

  return szabad
    .filter(h => {
      for (let i = 0; i < hours; i++) {
        if (!szabad.includes(h + i)) return false;
      }
      return true;
    })
    .map(h => ({
      hour:  h,
      taken: Array.from({length: hours}, (_, i) => h + i).some(hh => foglalt.includes(hh)),
    }));
}

/* ── Van-e a napnak bármilyen szabad (nem foglalt) időpontja? ─── */
function hasAvail(dateStr, hours) {
  return getSzabadOrak(dateStr, hours).some(s => !s.taken);
}

/* ═══════════════════════════════════════════════════════════════════
   MÓDVÁLASZTÓ (stúdió / Fanni)
   ═══════════════════════════════════════════════════════════════════ */
document.querySelectorAll('.bk-mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    /* a már kiválasztott módra újra kattintva visszaáll a kezdő állapot: a naptár / csomagok
       becsukódnak, és a nyíl is visszafordul (a CSS a data-chosen alapján forgatja) */
    if (btn.classList.contains('active') && bkWidget.dataset.chosen) {
      delete bkWidget.dataset.chosen;
      Object.assign(st, { hours: null, price: null, label: null, desc: null,
                          date: null, dateStr: null, hour: null });
      document.querySelectorAll('.bk-pkg-btn').forEach(b => b.classList.remove('active'));
      document.getElementById('bk-packages').classList.remove('has-selection');
      hideForms();
      renderCalendar();
      renderSlots();
      bkFrissit();
      // gépen az egér még a gombon van: a ráhúzásos zöld kiemelés csak akkor jöjjön vissza, ha lement róla
      btn.classList.add('bk-nohover');
      btn.addEventListener('mouseleave', () => btn.classList.remove('bk-nohover'), { once: true });
      btn.blur();
      return;
    }
    document.querySelectorAll('.bk-mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    bkWidget.dataset.chosen = '1';
    st.withFanni = btn.dataset.mode === 'fanni';
    st.utalvany  = btn.dataset.mode === 'utalvany';
    st.berletVetel = btn.dataset.mode === 'berlet' ? '' : null;
    modElemek();

    // Szelekció nullázása
    Object.assign(st, { hours: null, price: null, label: null, desc: null,
                        date: null, dateStr: null, hour: null });
    document.querySelectorAll('.bk-pkg-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('bk-packages').classList.remove('has-selection');
    hideForms();
    updateFeltetelek();
    jumpToEarliestAvailable();
    renderCalendar();
    renderSlots();
    // a típus ott marad; stúdiónál rögtön lenyílik a naptár, Fanninál előbb a csomagok
    bkFrissit();
    bkMutasd(csomagos()
      ? document.getElementById(st.berletVetel !== null ? 'bk-berlet-note' : st.utalvany ? 'bk-gift-note' : 'bk-pkg-note')
      : document.querySelector('.bk-main'));
  });
});


const kuldesFelirat = () => st.berletVetel !== null ? 'Bérlet megrendelése'
  : st.utalvany ? 'Utalvány megrendelése' : 'Foglalás elküldése';

/* A választott módhoz tartozó sávok és űrlapmezők. Utalványnál nincs
   naptár, létszám és fizetési mód (előre, átutalással fizetik), viszont kell
   a megajándékozott neve és az utalvány kinézete. A rejtett mezők required
   jelzését is levesszük, különben a böngésző nem engedné elküldeni. */
function modElemek() {
  const $ = id => document.getElementById(id);
  $('bk-duration-bar').hidden = csomagos();
  $('bk-packages').hidden     = !st.withFanni && !st.utalvany;
  $('bk-pkg-note').hidden     = !st.withFanni;
  $('bk-gift-note').hidden    = !st.utalvany;

  /* Bérletrendelés: új bérlet vagy feltöltés; évet csak akkor kérdezünk, ha több is választható. */
  const bv = st.berletVetel !== null;
  $('bk-berlet-note').hidden      = !bv;
  $('bk-berlet-valaszto').hidden  = !bv;
  $('bk-berlet-pay').hidden       = !bv;
  $('bk-field-berlet-ev').hidden  = !bv || berletEvek().length < 2;
  $('bk-field-berlet-kod').hidden = st.berletVetel !== 'feltoltes';
  $('b-berlet-kod').required      = st.berletVetel === 'feltoltes';

  $('bk-field-szemelyek').hidden = rendeles();
  szemMezo();
  /* ajándékutalvánnyal csak stúdiófotózást lehet fizetni */
  $('bk-pay-utalvany').hidden    = !st.withFanni;
  /* bérletkóddal csak stúdióbérlést lehet fizetni */
  $('bk-pay-berlet').hidden      = csomagos() || maiNap() < BERLET.tol;
  if (csomagos()) $('b-fizetes-berlet').checked = false;
  $('bk-mentett-le').hidden      = !berlettel();
  $('bk-payment-group').classList.toggle('bk-radio-group--3', !rendeles());
  if (!st.withFanni) $('b-fizetes-utalvany').checked = false;
  pluszFizetes();
  kodMezo();
  $('bk-field-kitoltve').hidden  = !st.utalvany;
  nevMezo();
  $('bk-field-minta').hidden     = !st.utalvany;
  /* bérlettel foglalva nincs mit fizetni és számlázni */
  $('bk-payment-title').hidden   = berlettel();
  $('bk-payment-group').hidden   = rendeles() || berlettel();
  $('bk-gift-pay').hidden        = !st.utalvany;
  document.querySelectorAll('input[name="fizetesi_mod"]').forEach(r => { r.required = !rendeles() && !berlettel(); });
  $('b-megjegyzes').placeholder  = rendeles()
    ? 'Ha bármi kérdésed van, ide írhatod...'
    : 'Egyéb kívánságok, kérdések...';
  $('booking-submit').textContent = kuldesFelirat();

  /* karácsony előtt a karácsonyfás kivitel az alapértelmezett */
  if (st.utalvany) {
    const minta = new Date().getMonth() >= 9 ? '3' : '2';
    const r = document.querySelector(`input[name="utalvany_minta"][value="${minta}"]`);
    if (r) r.checked = true;
  }
}

/* Bérlettel foglalva csak a bérleten felüli órákat kell fizetni: ilyenkor a
   fizetési módok közül a készpénz és az átutalás látszik. */
function pluszFizetes() {
  const $ = id => document.getElementById(id);
  const kell = pluszOrak() > 0;
  $('bk-payment-title').textContent = kell ? 'A további órák fizetése' : 'Fizetési mód';
  if (!berlettel()) return;   // a többit a modElemek állítja
  $('bk-payment-title').hidden = !kell;
  $('bk-payment-group').hidden = !kell;
  $('bk-pay-berlet').hidden = $('bk-pay-utalvany').hidden = true;
  $('bk-payment-group').classList.remove('bk-radio-group--3');
  document.querySelectorAll('input[name="fizetesi_mod"]').forEach(r => { r.required = kell; });
}

/* Bérletes foglalásnál (kóddal vagy bérlettel fizetve) a személyes adatok a bérletből jönnek. */
function adatMezok() {
  const $ = id => document.getElementById(id);
  const mentett = mentettAdattal();
  $('bk-mentett').hidden = !mentett;
  ['b-nev', 'b-email', 'b-telefon'].forEach(id => { $(id).closest('.bk-field').hidden = mentett; });
  $('b-nev').required = $('b-email').required = !mentett;
}

/* Az utalványkód mezője csak akkor kell, ha ajándékutalvánnyal fizetnek.
   Ilyenkor számlázási adat sem kell: az utalvány már ki van fizetve. */
const berletFizetes = () => !csomagos() && !berlettel() && document.getElementById('b-fizetes-berlet').checked;
function kodMezo() {
  const kell = st.withFanni && document.getElementById('b-fizetes-utalvany').checked;
  document.getElementById('bk-field-kod').hidden = !kell;
  document.getElementById('b-utalvany-kod').required = kell;
  const berletFiz = berletFizetes();
  document.getElementById('bk-field-fiz-berlet').hidden = !berletFiz;
  document.getElementById('b-fiz-berlet-kod').required = berletFiz;
  adatMezok();
  const kifizetve = kell || berletFiz || berlettel() || mentettAdattal();   // nincs mit számlázni, vagy megvannak az adatok
  document.getElementById('bk-billing').hidden = kifizetve;
  ['b-szamla-nev', 'b-iranyitoszam', 'b-telepules', 'b-kozterulet', 'b-hazszam']
    .forEach(id => { document.getElementById(id).required = !kifizetve; });
}
document.querySelectorAll('input[name="fizetesi_mod"]').forEach(r => r.addEventListener('change', kodMezo));

/* Utalványnál a név mező csak akkor kell, ha kitöltve kérik; üresen a
   vásárló maga tölti ki (a kódot akkor is ráírjuk). Az üres utalványt az
   üres név jelzi. */
function nevMezo() {
  const kitoltve = st.utalvany && document.getElementById('b-kitoltve-igen').checked;
  document.getElementById('bk-field-cimzett').hidden = !kitoltve;
  document.getElementById('b-utalvany-nev').required = kitoltve;
}
document.querySelectorAll('input[name="utalvany_kitoltve"]').forEach(r => r.addEventListener('change', nevMezo));

/* ═══════════════════════════════════════════════════════════════════
   CSOMAG VÁLASZTÓ (Fanni módban)
   ═══════════════════════════════════════════════════════════════════ */
/* a gombok ára az érvényes árlistából */
document.querySelectorAll('#bk-packages .bk-pkg-btn').forEach(btn => {
  const ar = ARLISTA.csomagok[btn.dataset.label];
  btn.dataset.price = ar;
  btn.querySelector('.bk-pkg-ft').textContent = `${ar.toLocaleString('hu-HU')} Ft`;
});

document.querySelectorAll('#bk-packages .bk-pkg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.bk-pkg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('bk-packages').classList.add('has-selection');
    st.hours = Number(btn.dataset.hours);
    st.price = Number(btn.dataset.price);
    st.label = btn.dataset.label;
    st.desc  = btn.dataset.desc || null;
    st.hour  = null;
    /* utalványnál nincs időpont: a csomag után rögtön az adatlap jön */
    if (st.utalvany) {
      bkFrissit();
      showFormPanel();
      setStep('form');
      return;
    }
    hideForms();
    updatePriceDisplay();
    renderCalendar();
    if (st.dateStr) renderSlots();
    bkFrissit();
    bkMutasd(document.querySelector('.bk-main'));   // a csomag után lenyílik a naptár
  });
});

/* ═══════════════════════════════════════════════════════════════════
   STÚDIÓBÉRLET
   Vásárlás: új bérlet vagy a meglévő kód feltöltése — mint az utalványnál,
   nincs időpont, rögtön az adatlap jön. Foglalás: a stúdióbérlésnél megadott
   kód egyenlegét a Worker mondja meg, az órákat is ő vonja le.
   ═══════════════════════════════════════════════════════════════════ */
(() => {
  const evek = berletEvek();
  document.getElementById('bk-berlet-evek').innerHTML = evek.map((ev, i) => `
    <label class="bk-radio-wrap" for="b-berlet-ev-${ev}">
      <input type="radio" class="bk-radio-input" id="b-berlet-ev-${ev}" name="berlet_ev" value="${ev}"${i === 0 ? ' checked' : ''} />
      <span class="bk-radio-box"></span>
      <span class="bk-radio-text">${ev}. december 31-ig</span>
    </label>`).join('');
})();
const berletEv = () => document.querySelector('input[name="berlet_ev"]:checked')?.value || String(berletEvek()[0]);

document.querySelectorAll('#bk-berlet-valaszto .bk-pkg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.bk-pkg-btn').forEach(b => b.classList.toggle('active', b === btn));
    st.berletVetel = btn.dataset.berlet;
    if (st.berlet) document.getElementById('b-berlet-kod').value = st.berlet.kod;
    st.price = BERLET.ar;
    st.label = st.berletVetel === 'feltoltes' ? 'Bérlet feltöltése' : 'Új bérlet';
    st.desc  = berletLeiras();
    modElemek();
    showFormPanel();
    setStep('form');
  });
});
const berletLeiras = () => `${BERLET.ora} óra · ${berletEv()}. december 31-ig`;
document.getElementById('bk-berlet-evek').addEventListener('change', () => {
  st.desc = berletLeiras();
  updatePriceDisplay();
});

/* A bérletkód megadása és levétele a stúdióbérlésnél */
const passForm  = document.getElementById('bk-pass-form');
const passOpen  = document.getElementById('bk-pass-open');
const passKod   = document.getElementById('bk-pass-kod');
const passOk    = document.getElementById('bk-pass-ok');
const passHiba  = document.getElementById('bk-pass-hiba');
const passAktiv = document.getElementById('bk-pass-aktiv');
document.querySelector('.bk-pass').hidden = maiNap() < BERLET.tol;   // amíg nem rendelhető, kód sincs

passOpen.addEventListener('click', () => {
  passForm.hidden = !passForm.hidden;
  passOpen.setAttribute('aria-expanded', String(!passForm.hidden));
  passHiba.hidden = true;
  if (!passForm.hidden) passKod.focus();
});

document.getElementById('bk-pass-veszek').addEventListener('click', () => document.querySelector('.bk-mode-btn[data-mode="berlet"]').click());

/* A bérlet állapotának átvezetése: egyenleg kiírása, árak, naptár (a karácsonyi napok is ettől függnek) */
function setBerlet(berlet) {
  st.berlet = berlet;
  document.getElementById('b-fizetes-berlet').checked = false;
  document.getElementById('b-fiz-berlet-kod').value = '';
  document.getElementById('bk-fiz-berlet-hiba').hidden = true;
  const van = !!berlet;
  passOpen.hidden  = van;
  passForm.hidden  = true;
  passOpen.setAttribute('aria-expanded', 'false');
  passHiba.hidden  = true;
  passAktiv.hidden = !van;
  if (van) {
    const idei = maiNap().slice(0, 4);
    const evek = Object.keys(berlet.evek).filter(ev => ev >= idei).sort();
    document.getElementById('bk-pass-szoveg').textContent = evek.length
      ? `${berlet.kod}: ${evek.map(ev => `a ${ev}. évre ${Math.max(0, berlet.evek[ev].maradt)} órád van`).join(', ')}.`
      : `${berlet.kod}: erre az évre nincs feltöltve.`;
  }
  // a nap, amit csak bérlettel lehetett kiválasztani, a bérlet levételével bezárul
  if (st.dateStr && karacsonyZarva(st.dateStr)) Object.assign(st, { date: null, dateStr: null, hour: null, hours: null, price: null, label: null });
  if (st.hour !== null && st.hours) {
    st.price = calcStudioPrice(st.hours);
    st.label = `${st.hours} óra · ${arSzoveg()}`;
  }
  modElemek();
  renderCalendar();
  renderSlots();
  bkFrissit();
}

/* Ugyanaz az ellenőrzés két helyről: a naptár előtt, vagy az adatlapon fizetési módként.
   Az adatlapon már van kijelölt időpont, ott azt is nézzük, elég-e rá az óra. Igazat ad vissza, ha sikerült. */
async function berletKodMegadas(mezo, gomb, hibaP, adatlapon = false) {
  const kod = mezo.value.trim().toUpperCase();
  const hiba = szoveg => { hibaP.textContent = szoveg; hibaP.hidden = false; };
  if (!kod) { hiba('Írd be a bérletkódodat.'); mezo.focus(); return false; }
  gomb.disabled = true;
  hibaP.hidden = true;
  try {
    const res = await fetch(`${WORKER_URL}/api/berlet`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kod }),
    });
    const v = await res.json().catch(() => ({}));
    if (!res.ok || !v.evek) {
      hiba(v.error || 'A bérletet most nem sikerült ellenőrizni. Próbáld újra később.');
      return false;
    }
    if (adatlapon) {
      const ev = st.dateStr.slice(0, 4), e = v.evek[ev];
      if (!e || !e.osszes) { hiba(`Ez a bérlet a ${ev}. évre nincs feltöltve.`); return false; }
      if (e.maradt < 1) { hiba(`Ezen a bérleten a ${ev}. évre nem maradt óra.`); return false; }
    }
    setBerlet({ kod: v.kod, evek: v.evek });
    return true;
  } catch {
    hiba('A bérletet most nem sikerült ellenőrizni. Próbáld újra később.');
    return false;
  } finally {
    gomb.disabled = false;
  }
}
const passMegad = () => berletKodMegadas(passKod, passOk, passHiba);
passOk.addEventListener('click', passMegad);
passKod.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); passMegad(); } });

const fizKod = document.getElementById('b-fiz-berlet-kod');
const fizOk  = document.getElementById('bk-fiz-berlet-ok');
async function berletFizetesMegad() {
  const jo = await berletKodMegadas(fizKod, fizOk, document.getElementById('bk-fiz-berlet-hiba'), true);
  if (jo) { updatePriceDisplay(); setStep('form', false); }
  return jo;
}
const adatlapTetejere = () => bkWidget.scrollIntoView({ behavior: 'smooth', block: 'start' });
fizOk.addEventListener('click', async () => { if (await berletFizetesMegad()) adatlapTetejere(); });
fizKod.addEventListener('keydown', async e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (await berletFizetesMegad()) adatlapTetejere();
});
/* az adatlapról is le lehet venni a bérletet; ha az időpont csak bérlettel volt nyitva, vissza a naptárhoz */
document.getElementById('bk-mentett-le').addEventListener('click', () => {
  passKod.value = '';
  setBerlet(null);
  if (st.hour === null) { hideForms(); setStep('pick'); return; }
  updatePriceDisplay();
  setStep('form', false);
});
document.getElementById('bk-pass-le').addEventListener('click', () => { passKod.value = ''; setBerlet(null); });

/* ═══════════════════════════════════════════════════════════════════
   NAPTÁR
   ═══════════════════════════════════════════════════════════════════ */
function renderCalendar() {
  const { calYear: yr, calMonth: mo } = st;
  document.getElementById('cal-month-label').textContent = `${yr} ${HONAPOK[mo]}`;

  const note = document.getElementById('bk-cal-note');
  note.hidden = !karacsonyZarva(`${yr}-${pad(mo + 1)}-01`);
  if (!note.hidden) {
    note.textContent = berlettel()
      ? `A ${yr}. évi karácsonyi időpontokat (november–december) bérlettel augusztus 1-jétől foglalhatod.`
      : `A ${yr}. évi karácsonyi időpontok (november–december) szeptember 1-jén nyílnak meg, stúdióbérlettel már augusztus 1-jén.`;
  }

  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  const today    = new Date(); today.setHours(0,0,0,0);
  const firstDay = new Date(yr, mo, 1);
  const lastDay  = new Date(yr, mo + 1, 0);

  let offset = firstDay.getDay() - 1;
  if (offset < 0) offset = 6;

  for (let i = 0; i < offset; i++) {
    const el = document.createElement('div');
    el.className = 'bk-cal-day bk-cal-day--empty';
    grid.appendChild(el);
  }

  for (let d = 1; d <= lastDay.getDate(); d++) {
    const date    = new Date(yr, mo, d);
    const dateStr = toDateStr(date);
    const isPast   = date <= today;
    const isAllowed = napEngedelyezett(date);

    const el       = document.createElement('div');
    const numSpan  = document.createElement('span');
    numSpan.className = 'bk-day-num';
    numSpan.textContent = d;
    el.appendChild(numSpan);

    el.className = 'bk-cal-day';

    if (date.getTime() === today.getTime()) el.classList.add('bk-cal-day--today');

    if (isPast || !isAllowed) {
      el.classList.add(isPast ? 'bk-cal-day--past' : 'bk-cal-day--off');
    } else {
      // Van-e elérhető időpont ezen a napon?
      const hours    = st.hours || 1;
      const hasSlots = hasAvail(dateStr, hours);

      if (hasSlots) {
        el.classList.add('bk-cal-day--avail');

        // Zöld pont — félig piros, ha a napon már van foglalt óra is (mint az adminban)
        const reszbenFoglalt = getSzabadOrak(dateStr, 1).some(s => s.taken);
        const dot = document.createElement('span');
        dot.className = reszbenFoglalt ? 'bk-day-dot bk-day-dot--mixed' : 'bk-day-dot';
        el.appendChild(dot);

        el.addEventListener('click', () => {
          document.querySelectorAll('.bk-cal-day--selected')
            .forEach(x => x.classList.remove('bk-cal-day--selected'));
          el.classList.add('bk-cal-day--selected');
          st.date    = date;
          st.dateStr = dateStr;
          st.hour    = null;
          hideForms();
          renderSlots();
          bkFrissit();   // telefonon a naptár helyére az időpontok kerülnek
        });
      } else {
        // Nincs szabad slot — megkülönböztetjük: "teljesen foglalt" vs "nincs munkaidő"
        const allSlots = getSzabadOrak(dateStr, hours);
        if (allSlots.length > 0) {
          el.classList.add('bk-cal-day--foglalt');
          const dot = document.createElement('span');
          dot.className = 'bk-day-dot bk-day-dot--taken';
          el.appendChild(dot);
        } else {
          el.classList.add('bk-cal-day--off');
        }
      }
    }

    if (st.dateStr === dateStr) el.classList.add('bk-cal-day--selected');
    grid.appendChild(el);
  }

  /* mindig 6 sor, hogy hónapváltáskor ne ugráljon a naptár magassága */
  while (grid.children.length < 42) {
    const el = document.createElement('div');
    el.className = 'bk-cal-day bk-cal-day--empty';
    grid.appendChild(el);
  }
}

document.getElementById('cal-prev').addEventListener('click', () => {
  st.calMonth--;
  if (st.calMonth < 0) { st.calMonth = 11; st.calYear--; }
  renderCalendar();
});
document.getElementById('cal-next').addEventListener('click', () => {
  st.calMonth++;
  if (st.calMonth > 11) { st.calMonth = 0; st.calYear++; }
  renderCalendar();
});

/* ═══════════════════════════════════════════════════════════════════
   IDŐPONTOK
   ═══════════════════════════════════════════════════════════════════ */
const SLOT_PLACEHOLDER = `
  <div class="bk-slots-placeholder">
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round">
      <rect x="3" y="4" width="18" height="18" rx="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/>
      <line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
    <p>Kattints egy zöld pontos napra<br>az elérhető időpontok megtekintéséhez</p>
  </div>`;

/* Karácsonyi díszlet: erre az időszakra eső nap kiválasztásakor figyelmeztetés jelenik meg */
const KARACSONY = { tol: '2026-10-19', ig: '2026-12-31' };
const KARACSONY_NOTE = `<p class="bk-slots-note bk-slots-note--xmas"><strong><svg class="bk-xmas-fenyo" viewBox="0 0 12 14" aria-hidden="true"><path d="M6 1.2 9.6 6.2H7.9L10.8 10.4H1.2L4.1 6.2H2.4Z" fill="currentColor"/><rect x="5.2" y="10.4" width="1.6" height="2.4" fill="currentColor"/><circle cx="6" cy="1.2" r="1.1" fill="currentColor"/></svg>Karácsonyi díszlet</strong>Október 19-től karácsonyi dekoráció van a stúdióban. Ha nem ezt a díszletet szeretnéd, a foglalás előtt vedd fel velünk a kapcsolatot: <a href="mailto:info@studiofreya.hu">info@studiofreya.hu</a>, <a href="tel:+36303066297">+36 30 306 6297</a>.</p>`;

/* telefonon: „‹ Másik nap” — vissza a naptárhoz */
document.getElementById('slots-header').addEventListener('click', e => {
  if (!e.target.closest('.bk-daybtn')) return;
  Object.assign(st, { date: null, dateStr: null, hour: null });
  hideForms();
  renderCalendar();
  renderSlots();
  bkFrissit();
});

function renderSlots() {
  const container = document.getElementById('time-slots');
  const header    = document.getElementById('slots-header');
  container.innerHTML = '';
  updateNextBtn();

  if (!st.dateStr) {
    header.innerHTML = '<span class="bk-slots-title">Válassz napot a naptárból</span>';
    container.innerHTML = SLOT_PLACEHOLDER;
    return;
  }

  const karacsonyi = st.dateStr >= KARACSONY.tol && st.dateStr <= KARACSONY.ig;
  const orakTipp = st.withFanni ? '' : '<span class="bk-slots-hint">Több egymás utáni órát is kijelölhetsz.</span>';
  header.innerHTML = `<span class="bk-slots-title">${fmtDateHU(st.date)}</span>` +
    '<button type="button" class="bk-daybtn"><span aria-hidden="true">←</span> Másik nap</button>' +   // telefonon a naptárhoz vissza
    `${orakTipp}${karacsonyi ? KARACSONY_NOTE : ''}`;

  if (st.withFanni) {
    if (!st.hours) {
      container.innerHTML = '<p class="bk-no-slots">Válassz csomagot a foglalás elején!</p>';
      return;
    }
    renderSlotsFanni(container);
  } else {
    renderSlotsStudio(container);
  }
}

/* ── Stúdió: egyéni 1 órás slotok, többes kijelölés ──────────── */
function renderSlotsStudio(container) {
  const slots = getSzabadOrak(st.dateStr, 1);

  if (slots.length === 0) {
    container.innerHTML = '<p class="bk-no-slots">Erre a napra nincs elérhető időpont.</p>';
    return;
  }

  slots.forEach(({ hour, taken }) => {
    const inRange  = st.hour !== null && hour >= st.hour && hour < st.hour + (st.hours || 0);
    const isExtend = !taken && st.hour !== null && hour === st.hour + (st.hours || 0)
                     && slots.some(s => s.hour === hour && !s.taken);

    const el = document.createElement('div');
    if (taken)         el.className = 'bk-slot bk-slot--taken';
    else if (inRange)  el.className = 'bk-slot bk-slot--selected';
    else if (isExtend) el.className = 'bk-slot bk-slot--free bk-slot--extend';
    else               el.className = 'bk-slot bk-slot--free';

    const labelText = taken ? 'Foglalt'
      : inRange   ? 'Kiválasztva'
      : isExtend  ? '+ bővítés'
      : 'Szabad';

    el.innerHTML = `
      <span class="bk-slot-dot"></span>
      <span class="bk-slot-time">${pad(hour)}:00 – ${pad(hour + 1)}:00</span>
      <span class="bk-slot-label">${labelText}</span>
    `;

    if (!taken) {
      el.addEventListener('click', () => {
        if (isExtend) {
          st.hours = (st.hours || 0) + 1;
        } else if (inRange) {
          if (st.hours <= 1) {
            // egyetlen kijelölt: töröl
            st.hour = null; st.hours = null; st.price = null; st.label = null;
          } else if (hour === st.hour + st.hours - 1) {
            // utolsó: csökkent
            st.hours--;
          } else if (hour === st.hour) {
            // első: előrébb lép
            st.hour++; st.hours--;
          } else {
            // közép: új kijelölés innen
            st.hour = hour; st.hours = 1;
          }
        } else {
          // új kijelölés
          st.hour = hour; st.hours = 1;
        }

        if (st.hour !== null) {
          st.price = calcStudioPrice(st.hours);
          st.label = `${st.hours} óra · ${arSzoveg()}`;
        }

        renderSlots();
        updatePriceDisplay();
        if (st.hour === null) hideForms();
      });
    }

    container.appendChild(el);
  });
}

/* ── Fanni: fix időtartam, egyszerű kijelölés ─────────────────── */
function renderSlotsFanni(container) {
  const slots = getSzabadOrak(st.dateStr, st.hours);

  if (slots.length === 0) {
    container.innerHTML = '<p class="bk-no-slots">Erre a napra nincs elérhető időpont.</p>';
    return;
  }

  slots.forEach(({ hour, taken }) => {
    const el = document.createElement('div');
    el.className = `bk-slot bk-slot--${taken ? 'taken' : 'free'}`;
    if (!taken && st.hour === hour) el.classList.add('bk-slot--selected');

    el.innerHTML = `
      <span class="bk-slot-dot"></span>
      <span class="bk-slot-time">${fmtHour(hour, st.hours)}</span>
      <span class="bk-slot-label">${taken ? 'Foglalt' : 'Szabad'}</span>
    `;

    if (!taken) {
      el.addEventListener('click', () => {
        document.querySelectorAll('.bk-slot--selected')
          .forEach(s => s.classList.remove('bk-slot--selected'));
        el.classList.add('bk-slot--selected');
        st.hour = hour;
        showFormPanel();
        setStep('form');
      });
    }

    container.appendChild(el);
  });
}

/* ═══════════════════════════════════════════════════════════════════
   FORM PANEL
   ═══════════════════════════════════════════════════════════════════ */
function showFormPanel() {
  const hours = st.hours || 1;

  // Rejtett mezők
  document.getElementById('hidden-duration').value = st.label || `${hours} óra`;
  document.getElementById('hidden-price').value    = st.price !== null ? st.price.toLocaleString('hu-HU') + ' Ft' : '';
  document.getElementById('hidden-date').value     = st.dateStr ?? '';
  document.getElementById('hidden-time').value     = st.hour !== null ? `${pad(st.hour)}:00` : '';

  // Badge
  const badge = document.getElementById('bk-selection-badge');
  const timeLabel  = st.hour !== null ? fmtHour(st.hour, hours) : '—';
  const dateLabel = st.date
    ? st.date.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })
    : '—';

  badge.innerHTML = rendeles()
    ? `${st.utalvany ? 'Ajándékutalvány' : 'Stúdióbérlet'}<span class="bk-badge-sep"></span>${st.label || ''}`
    : `
    ${dateLabel}
    <span class="bk-badge-sep"></span>
    ${timeLabel}
  `;

  const panel = document.getElementById('bk-form-panel');
  panel.hidden = false;
  updatePriceDisplay();
}

function hideForms() {
  document.getElementById('bk-form-panel').hidden = true;
  document.getElementById('bk-price-display').hidden = true;
}

function updatePriceDisplay() {
  const display = document.getElementById('bk-price-display');
  if (st.price === null) { display.hidden = true; return; }
  display.hidden = false;

  const labelEl  = document.getElementById('bk-price-label');
  const amountEl = document.getElementById('bk-price-amount');

  if (csomagos() && st.label) {
    // Fanni / utalvány mód: "2. csomag" + leírás
    labelEl.innerHTML = `<strong>${st.label}</strong>${st.desc ? `<br><span>${st.desc}</span>` : ''}`;
  } else {
    // Stúdió mód: "X óra"
    /* bérlettel azt is kiírjuk, mennyi óra marad a foglalás után */
    const utana = berlettel() && st.dateStr ? berletMaradt() - st.hours : null;
    const ev = (st.dateStr || '').slice(0, 4), plusz = pluszOrak();
    labelEl.innerHTML = `<strong>${st.hours} óra</strong>` + (plusz
      ? `<br><span>A bérleteden a ${ev}. évre ${berletMaradt()} óra van, ezt levonjuk. A további ${plusz} óra ${ft(ARLISTA.tovabbiOra)}/óra, ezt készpénzzel vagy átutalással fizeted.</span>`
      : utana !== null && utana >= 0
      ? `<br><span>A bérleteden ${berletMaradt()} óra van a ${ev}. évre, a foglalás után ${utana} óra marad.</span>` : '');
  }
  amountEl.textContent = berlettel() ? (pluszOrak() ? `+ ${ft(st.price)}` : 'Bérletből') : arSzoveg();
  pluszFizetes();
}

/* Módosítás gomb */
document.getElementById('bk-change-btn').addEventListener('click', () => {
  st.hour = null;
  document.querySelectorAll('.bk-slot--selected')
    .forEach(s => s.classList.remove('bk-slot--selected'));
  hideForms();
  document.getElementById('foglalas').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* ═══════════════════════════════════════════════════════════════════
   KÜLDÉS
   ═══════════════════════════════════════════════════════════════════ */
const bookingForm = document.getElementById('booking-form');

/* ─── Segédfüggvények ────────────────────────────────────────────── */
function validateEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}
function validatePhone(v) {
  if (!v.trim()) return true;
  const digits = v.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 13;
}

function setFieldError(inputEl, errEl, isError) {
  inputEl.classList.toggle('invalid', isError);
  errEl.classList.toggle('visible', isError);
}

/* ─── Email és telefon: valós idejű visszajelzés ─────────────────── */
const emailInput      = document.getElementById('b-email');
const telefonInput    = document.getElementById('b-telefon');
const emailErr        = document.getElementById('b-email-err');
const telefonErr      = document.getElementById('b-telefon-err');
const feltetelek      = document.getElementById('b-feltetelek');
const feltetelekenErr = document.getElementById('b-feltetelek-err');
const adatkezeles     = document.getElementById('b-adatkezeles');
const adatkezelesErr  = document.getElementById('b-adatkezeles-err');

let emailTouched   = false;
let telefonTouched = false;

emailInput.addEventListener('blur', () => {
  emailTouched = true;
  setFieldError(emailInput, emailErr, !validateEmail(emailInput.value));
});
emailInput.addEventListener('input', () => {
  if (emailTouched) setFieldError(emailInput, emailErr, emailInput.value && !validateEmail(emailInput.value));
});

telefonInput.addEventListener('blur', () => {
  telefonTouched = true;
  if (telefonInput.value) setFieldError(telefonInput, telefonErr, !validatePhone(telefonInput.value));
  else setFieldError(telefonInput, telefonErr, false);
});
telefonInput.addEventListener('input', () => {
  if (telefonTouched) setFieldError(telefonInput, telefonErr, telefonInput.value && !validatePhone(telefonInput.value));
});

feltetelek.addEventListener('change', () => {
  setFieldError(feltetelek, feltetelekenErr, !feltetelek.checked);
});
adatkezeles.addEventListener('change', () => {
  setFieldError(adatkezeles, adatkezelesErr, !adatkezeles.checked);
});

/* ─── Létszám: legfeljebb 7 fő, vagy több (akkor előre egyeztetni kell) ─── */
function szemMezo() {
  document.getElementById('bk-szem-figy').hidden = !document.getElementById('b-szem-tobb').checked;
}
document.querySelectorAll('input[name="szemelyek"]').forEach(r => r.addEventListener('change', szemMezo));

bookingForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  /* Ha az oldal éjfél előtt nyílt meg, és közben új árlista lépett életbe, ne a régi árral menjen el. */
  if (aktualisArlista() !== ARLISTA) {
    alert('Időközben életbe léptek az új áraink. Az oldal frissül, kérlek ellenőrizd az árat, és küldd el újra.');
    location.reload();
    return;
  }

  if (st.berletVetel === null && !st.hours) { alert(csomagos() ? 'Kérlek válassz csomagot!' : 'Kérlek válassz időtartamot!'); return; }
  if (!rendeles() && !st.dateStr)      { alert('Kérlek válassz dátumot!');     return; }
  if (!rendeles() && st.hour === null) { alert('Kérlek válassz időpontot!');   return; }
  /* beírt, de még nem ellenőrzött bérletkód: előbb ellenőrizzük, és ha rendben van, megy tovább a küldés */
  if (berletFizetes()) {
    if (await berletFizetesMegad()) {
      // ha a bérlet nem fedezi az egészet, előbb a további órák fizetési módját kell kiválasztani
      if (pluszOrak()) document.getElementById('bk-payment-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
      else bookingForm.requestSubmit();
    }
    return;
  }

  const mentett = mentettAdattal();
  if (!mentett && !validateEmail(emailInput.value)) {
    setFieldError(emailInput, emailErr, true);
    emailInput.focus();
    return;
  }
  if (!mentett && !validatePhone(telefonInput.value)) {
    setFieldError(telefonInput, telefonErr, true);
    telefonInput.focus();
    return;
  }
  const cimzettInput = document.getElementById('b-utalvany-nev');
  const kitoltve = document.getElementById('b-kitoltve-igen').checked;
  if (st.utalvany && kitoltve && !cimzettInput.value.trim()) {
    cimzettInput.focus();
    alert('Kérlek add meg, kinek szól az utalvány.');
    return;
  }
  const kodInput = document.getElementById('b-utalvany-kod');
  const utalvannyal = st.withFanni && document.getElementById('b-fizetes-utalvany').checked;
  if (utalvannyal && !kodInput.value.trim()) {
    kodInput.focus();
    alert('Kérlek add meg az ajándékutalvány kódját.');
    return;
  }
  const berletKodInput = document.getElementById('b-berlet-kod');
  if (st.berletVetel === 'feltoltes' && !berletKodInput.value.trim()) {
    berletKodInput.focus();
    alert('Kérlek add meg a feltöltendő bérlet kódját.');
    return;
  }
  const berletes = berlettel();
  const pluszFizMod = document.querySelector('input[name="fizetesi_mod"]:checked')?.value || '';
  if (berletes && pluszOrak() && !['Készpénz', 'Átutalás'].includes(pluszFizMod)) {
    document.getElementById('bk-payment-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
    alert('Kérlek válaszd ki, hogyan fizeted a bérleten felüli órákat.');
    return;
  }

  const feltetelekhiba = !feltetelek.checked;
  const adatkezeleshiba = !adatkezeles.checked;
  setFieldError(feltetelek, feltetelekenErr, feltetelekhiba);
  setFieldError(adatkezeles, adatkezelesErr, adatkezeleshiba);
  if (feltetelekhiba || adatkezeleshiba) return;

  const btn = document.getElementById('booking-submit');
  btn.disabled  = true;
  btn.textContent = 'Küldés…';

  /* A foglalás adatai — ugyanaz megy a Workernek és a Web3Formsnak, hogy a
     kettő ne tudjon szétcsúszni. */
  /* Utalványnál a dátum a megrendelés napja (a bevétel ehhez a naphoz
     tartozik), időpont nincs. */
  const ma = maiNap();
  const adatok = {
    tipus:      st.berletVetel !== null ? 'Stúdióbérlet' : st.utalvany ? 'Ajándékutalvány' : st.withFanni ? 'Stúdiófotózás' : 'Stúdióbérlés',
    csomag:     csomagos() ? (st.label || '') : '',
    nev:        mentett ? '' : document.getElementById('b-nev').value,
    email:      mentett ? '' : document.getElementById('b-email').value,
    telefon:    mentett ? '' : document.getElementById('b-telefon').value,
    szemelyek:  rendeles() ? '' : (document.querySelector('input[name="szemelyek"]:checked')?.value || ''),
    megjegyzes: document.getElementById('b-megjegyzes').value,
    fizetesi_mod:     rendeles() ? 'Átutalás' : berletes ? (pluszOrak() ? `Stúdióbérlet + ${pluszFizMod}` : 'Stúdióbérlet') : (document.querySelector('input[name="fizetesi_mod"]:checked')?.value || ''),
    szamlazasi_nev:   utalvannyal || berletes || mentett ? '' : document.getElementById('b-szamla-nev').value,
    szamlazasi_cim:   utalvannyal || berletes || mentett ? '' : `${document.getElementById('b-iranyitoszam').value} ${document.getElementById('b-telepules').value}, ${document.getElementById('b-kozterulet').value} ${document.getElementById('b-hazszam').value}.`,
    adoszam:    utalvannyal || berletes || mentett ? '' : document.getElementById('b-adoszam').value,
    idotartam:  rendeles() ? '' : `${st.hours} óra`,
    ar:         st.price !== null ? st.price.toLocaleString('hu-HU') + ' Ft' : '',
    datum:      rendeles() ? ma : st.dateStr,
    idopont:    rendeles() ? '' : `${pad(st.hour)}:00 – ${pad(st.hour + st.hours)}:00`,
    ...(st.utalvany ? {
      utalvany_kitoltes: kitoltve ? 'Kitöltve kéri' : 'Üresen kéri (kézzel tölti ki)',
      utalvany_nev:   kitoltve ? cimzettInput.value.trim() : '',
      utalvany_minta: document.querySelector('input[name="utalvany_minta"]:checked')?.value || '2',
    } : {}),
    ...(utalvannyal ? { utalvany_kod: kodInput.value.trim().toUpperCase() } : {}),
    ...(st.berletVetel !== null ? {
      berlet_ev:  berletEv(),
      berlet_kod: st.berletVetel === 'feltoltes' ? berletKodInput.value.trim().toUpperCase() : '',
    } : {}),
    ...(berletes ? { berlet_kod: st.berlet.kod, ...(pluszOrak() ? { plusz_fizetes: pluszFizMod } : {}) } : {}),
  };

  /* A Worker rögzíti a foglalást, és közben ellenőrzi, hogy időközben nem
     vitte-e el más ugyanazt az órát. Ha nem elérhető, a foglalás az e-maillel
     akkor is elmegy — a rendszer a Worker nélkül is működik. Ilyenkor viszont
     az admin letöltése sem látja, ezért ezt az e-mail tárgyában jelezzük. */
  /* A bérletes foglalást csak a Worker tudja elszámolni: ha ő nem fogadja el,
     nem megy tovább e-mailben sem. Ugyanígy a még meg nem nyílt karácsonyi nap. */
  const megall = szoveg => {
    btn.disabled = false;
    btn.textContent = kuldesFelirat();
    alert(szoveg);
  };
  let workerHiba = WORKER_URL ? '' : null;
  if (WORKER_URL) {
    try {
      const res = await fetch(`${WORKER_URL}/api/${st.berletVetel !== null ? 'berlet-rendeles' : st.utalvany ? 'utalvany' : 'foglalas'}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rendeles() ? adatok : { ...adatok, ora: st.hour, orak: st.hours }),
      });
      if (res.status === 409) {
        const valasz = await res.json().catch(() => ({}));
        /* Ugyanabba az állapotba állunk vissza, mint a "Módosítás" gombnál:
           kiválasztás törlése, űrlap becsukása, friss időpontlista. */
        await frissitFoglaltsagot();
        st.hour = null;
        document.querySelectorAll('.bk-slot--selected')
          .forEach(s => s.classList.remove('bk-slot--selected'));
        hideForms();
        renderSlots();
        btn.disabled = false;
        btn.textContent = 'Foglalás elküldése';
        alert(valasz.error || 'Ezt az időpontot időközben lefoglalták. Kérlek válassz másikat.');
        document.getElementById('foglalas').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (!res.ok) {
        const valasz = await res.json().catch(() => ({}));
        if (berletes || valasz.berlet || valasz.zarolt) {
          megall(valasz.error || 'A foglalást most nem sikerült elküldeni. Próbáld újra később, vagy írj nekünk.');
          return;
        }
        workerHiba = `${res.status}${valasz.error ? ` – ${valasz.error}` : ''}`;
      }
    } catch {
      if (berletes) {
        megall('A bérletes foglalás most nem érhető el. Próbáld újra később, vagy írj nekünk.');
        return;
      }
      // Nem elérhető a Worker — megyünk tovább, az e-mail a fontos
      workerHiba = 'nem elérhető';
    }
  }

  // Azonnali helyi frissítés (email és GitHub eredményétől függetlenül)
  if (!rendeles()) {
    if (!FOGLALT[st.dateStr]) FOGLALT[st.dateStr] = [];
    const bookedHours = Array.from({ length: st.hours || 1 }, (_, i) => st.hour + i);
    bookedHours.forEach(h => {
      if (!FOGLALT[st.dateStr].includes(h)) FOGLALT[st.dateStr].push(h);
    });
  }

  // Email küldése (nem blokkoló — ha sikertelen, a foglalás akkor is elmegy)
  fetch('https://api.web3forms.com/submit', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      access_key: 'aba153bd-ed5e-4516-bfea-dc7e2ca838b4',
      subject:    `${workerHiba ? '⚠️ NINCS AZ ADMINBAN – ' : ''}` + (st.berletVetel !== null
        ? `Új bérletrendelés – ${st.label} – ${berletEv()}`
        : st.utalvany
        ? `Új ajándékutalvány-rendelés – ${st.label} – ${adatok.utalvany_nev || 'üresen'}`
        : `Új foglalás – ${st.dateStr} ${pad(st.hour)}:00`),
      ...(workerHiba ? { worker_hiba: workerHiba } : {}),
      from_name:  adatok.nev || `Bérletes – ${adatok.berlet_kod}`,
      ...adatok,
      ...(mentett ? { nev: `Bérletes – ${adatok.berlet_kod} (az adatai az adminban)`, email: undefined, telefon: undefined } : {}),
    }),
  }).catch(() => {});

  showSuccess();
});

/* bérletes foglalás után: mennyit vontunk le, mennyi maradt, és ha volt, a további órák fizetése */
function berletSikerSzoveg() {
  const plusz = pluszOrak(), levont = st.hours - plusz, ev = st.dateStr.slice(0, 4);
  const fiz = document.querySelector('input[name="fizetesi_mod"]:checked')?.value;
  return `Köszönjük! A bérletedből ${levont} órát levontunk, a ${ev}. évre ${berletMaradt() - levont} órád maradt.<br>`
    + (plusz ? `A további ${plusz} óra díját (${ft(st.price)}) ${fiz === 'Átutalás' ? 'átutalással fizeted, az adatokat e-mailben küldjük' : 'a stúdióban, készpénzzel fizeted'}.<br>` : '')
    + '1 munkanapon belül e-mailben megerősítjük az időpontodat.';
}

function showSuccess() {
  document.getElementById('booking-reset').textContent = rendeles() ? 'Vissza a választáshoz' : 'Új foglalás';
  document.getElementById('bk-success-title').textContent = rendeles() ? 'Megrendelés elküldve!' : 'Foglalás elküldve!';
  document.getElementById('bk-success-text').innerHTML = st.berletVetel !== null
    ? 'Köszönjük! 1 munkanapon belül e-mailben elküldjük az átutalási adatokat.<br>' + (st.berletVetel === 'feltoltes'
      ? 'A befizetés után feltöltjük a bérletedet, és e-mailben szólunk.'
      : 'A befizetés után e-mailben küldjük a bérletkódodat.')
    : st.utalvany
    ? 'Köszönjük! 1 munkanapon belül e-mailben elküldjük az átutalási adatokat.<br>A befizetés után PDF-ben küldjük az ajándékutalványt.'
    : berlettel()
    ? berletSikerSzoveg()
    : 'Köszönjük! 1 munkanapon belül e-mailben megerősítjük az időpontodat.<br>Találkozunk a stúdióban – 8200 Veszprém, Rákóczi Ferenc utca 4.';
  document.getElementById('bk-gift-note').hidden     = true;
  document.getElementById('bk-berlet-note').hidden   = true;
  document.getElementById('bk-berlet-valaszto').hidden = true;
  document.querySelector('.bk-mode-bar').hidden      = true;
  document.querySelector('.bk-duration-bar').hidden  = true;
  document.getElementById('bk-packages').hidden      = true;
  document.getElementById('bk-pkg-note').hidden      = true;
  document.querySelector('.bk-main').hidden          = true;
  document.getElementById('bk-form-panel').hidden    = true;
  document.getElementById('booking-success').hidden  = false;
  setStep('done', false);

  /* A siker-panel jóval alacsonyabb, mint a widget, amit lecserél: a szekció
     ~1100 px-szel összemegy. A görgetési pozíció viszont marad, így a látogató
     a lábléc környékén találná magát, és el sem olvasná a visszaigazolást.
     Ezért — ahogy minden más állapotváltásnál — visszaléptetjük a szekcióra. */
  document.getElementById('foglalas').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.getElementById('booking-reset').addEventListener('click', () => {
  Object.assign(st, { withFanni: false, utalvany: false, berletVetel: null, hours: null, price: null, label: null, desc: null,
                      date: null, dateStr: null, hour: null });

  document.querySelectorAll('.bk-mode-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  document.getElementById('bk-duration-bar').hidden = false;
  document.getElementById('bk-packages').hidden     = true;
  document.querySelector('.bk-mode-bar').hidden      = false;
  document.querySelector('.bk-duration-bar').hidden  = false;
  document.querySelector('.bk-main').hidden          = false;
  document.getElementById('booking-success').hidden  = true;

  document.querySelectorAll('.bk-pkg-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('bk-packages').classList.remove('has-selection');
  bookingForm.reset();
  passKod.value = '';
  setBerlet(null);
  updateFeltetelek();

  const btn = document.getElementById('booking-submit');
  btn.disabled  = false;

  renderCalendar();
  renderSlots();
  hideForms();
  delete bkWidget.dataset.chosen;
  setStep('pick', false);

  document.getElementById('foglalas').scrollIntoView({ behavior: 'smooth' });
});

/* ─── Inicializálás ───────────────────────────────────────────── */
renderCalendar();
renderSlots();
setStep('pick', false);

/* ─── "Stúdiófotózást foglalok" gomb: Fanni módba vált, és a foglaláshoz görget ─────
   Az állapotot előbb állítjuk be, és csak utána görgetünk — így a cél már végleges
   magasságú oldalon van, és nincs mit „ugrálnia” érkezéskor. */
function csomagosModraValt(e, mod) {
  e.preventDefault();
  document.querySelectorAll('.bk-mode-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === mod);
  });
  bkWidget.dataset.chosen = '1';
  st.withFanni = mod === 'fanni';
  st.utalvany  = mod === 'utalvany';
  st.berletVetel = mod === 'berlet' ? '' : null;
  Object.assign(st, { hours: null, price: null, label: null,
                      date: null, dateStr: null, hour: null });
  modElemek();
  document.querySelectorAll('.bk-pkg-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('bk-packages').classList.remove('has-selection');
  hideForms();
  updateFeltetelek();
  renderCalendar();
  renderSlots();
  setStep('pick', false);

  const cel = document.getElementById('foglalas');
  if (mobilNezet()) gorgessIde(cel);
  else cel.scrollIntoView({ behavior: 'smooth' });
}
document.getElementById('btn-with-fotos-pkg')?.addEventListener('click', e => csomagosModraValt(e, 'fanni'));
document.getElementById('btn-utalvany')?.addEventListener('click', e => csomagosModraValt(e, 'utalvany'));
document.getElementById('btn-berlet')?.addEventListener('click', e => csomagosModraValt(e, 'berlet'));

/* ─── GYIK: az egész lista egy kattintással nyílik / záródik ─── */
(function () {
  const section = document.getElementById('gyik');
  const toggle  = document.getElementById('faq-all-toggle');
  if (!section || !toggle) return;
  const setOpen = open => {
    section.classList.toggle('faq-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(!section.classList.contains('faq-open')));
  // a menüből / láblécből érkezve rögtön látszódjon a lista
  document.querySelectorAll('a[href="#gyik"]').forEach(a => a.addEventListener('click', () => setOpen(true)));
  if (location.hash === '#gyik') setOpen(true);
})();

/* ─── Adatkezelési tájékoztató modál ─────────────────────────── */
const privacyModal   = document.getElementById('privacy-modal');
const openPrivacyBtn = document.getElementById('open-privacy');
const closePrivacyBtn = document.getElementById('close-privacy');

function openPrivacyModal(e) {
  e && e.preventDefault();
  privacyModal.hidden = false;
  document.body.style.overflow = 'hidden';
  closePrivacyBtn.focus();
}

function closePrivacyModal() {
  privacyModal.hidden = true;
  document.body.style.overflow = '';
  openPrivacyBtn.focus();
}

openPrivacyBtn.addEventListener('click', openPrivacyModal);
closePrivacyBtn.addEventListener('click', closePrivacyModal);
document.getElementById('open-privacy-footer')?.addEventListener('click', openPrivacyModal);

privacyModal.addEventListener('click', (e) => {
  if (e.target === privacyModal) closePrivacyModal();
});

/* ─── ÁSZF modál ──────────────────────────────────────────────── */
function makeModal(overlayId, closeId, openIds) {
  const overlay  = document.getElementById(overlayId);
  const closeBtn = document.getElementById(closeId);
  const open  = () => { overlay.hidden = false; document.body.style.overflow = 'hidden'; closeBtn.focus(); };
  const close = () => { overlay.hidden = true;  document.body.style.overflow = ''; };
  openIds.forEach(id => document.getElementById(id)?.addEventListener('click', open));
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  return close;
}

const closeAszf       = makeModal('aszf-modal',       'close-aszf',       ['open-aszf']);
const closeFootozas   = makeModal('fotozas-modal',    'close-fotozas',    ['open-fotozas']);
const closeImpresszum = makeModal('impresszum-modal', 'close-impresszum', ['open-impresszum']);
const closeUtalvany   = makeModal('utalvany-modal',   'close-utalvany',   ['open-utalvany-feltetelek']);
const closeBerlet     = makeModal('berlet-modal',     'close-berlet',     ['open-berlet-feltetelek']);

/* A visszaigazoló e-mailekből linkelhető feltételek: studiofreya.hu/#berlesi-feltetelek, /#fotozasi-feltetelek */
const HASH_MODALS = { '#berlesi-feltetelek': 'open-aszf', '#fotozasi-feltetelek': 'open-fotozas',
                      '#ajandekutalvany-feltetelek': 'open-utalvany-feltetelek',
                      '#studioberlet-feltetelek': 'open-berlet-feltetelek',
                      '#adatkezeles': 'open-privacy-footer' };
function openModalFromHash() {
  const btnId = HASH_MODALS[location.hash];
  if (btnId) document.getElementById(btnId)?.click();
}
openModalFromHash();
window.addEventListener('hashchange', openModalFromHash);

/* ── Feltételek checkbox — módtól függő ──────────────────────── */
function updateFeltetelek() {
  const btn  = document.getElementById('open-feltetelek-form');
  const cb   = document.getElementById('b-feltetelek');
  const err  = document.getElementById('b-feltetelek-err');
  if (st.berletVetel !== null) {
    btn.textContent = 'Stúdióbérlet feltételeit';
    btn.onclick = (e) => { e.preventDefault(); document.getElementById('berlet-modal').hidden = false; document.body.style.overflow = 'hidden'; };
    err.textContent = 'Kérlek fogadd el a stúdióbérlet feltételeit.';
  } else if (st.utalvany) {
    btn.textContent = 'Ajándékutalvány feltételeit';
    btn.onclick = (e) => { e.preventDefault(); document.getElementById('utalvany-modal').hidden = false; document.body.style.overflow = 'hidden'; };
    err.textContent = 'Kérlek fogadd el az ajándékutalvány feltételeit.';
  } else if (st.withFanni) {
    btn.textContent = 'Fotózási feltételeket';
    btn.onclick = (e) => { e.preventDefault(); document.getElementById('fotozas-modal').hidden = false; document.body.style.overflow = 'hidden'; };
    err.textContent = 'Kérlek fogadd el a fotózási feltételeket.';
  } else {
    btn.textContent = 'Bérlési feltételeket';
    btn.onclick = (e) => { e.preventDefault(); document.getElementById('aszf-modal').hidden = false; document.body.style.overflow = 'hidden'; };
    err.textContent = 'Kérlek fogadd el a bérlési feltételeket.';
  }
  cb.checked = false;
}
updateFeltetelek();

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!privacyModal.hidden)                               closePrivacyModal();
  if (!document.getElementById('aszf-modal').hidden)        closeAszf();
  if (!document.getElementById('fotozas-modal').hidden)     closeFootozas();
  if (!document.getElementById('impresszum-modal').hidden)  closeImpresszum();
  if (!document.getElementById('utalvany-modal').hidden)    closeUtalvany();
  if (!document.getElementById('berlet-modal').hidden)      closeBerlet();
  if (!document.getElementById('studio-lightbox').hidden)   lbClose();
});

/* ═══════════════════════════════════════════════════════════════════
   FANNI PORTFÓLIÓ — oszloponkénti léptetés
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  document.querySelectorAll('.fanni-portfolio-carousel').forEach(carousel => {
    const items = Array.from(carousel.querySelectorAll('.fanni-portfolio-item'));
    // lapozó csíkok a kép alá, mint a stúdió szobáinál
    const dots = document.createElement('div');
    dots.className = 'fanni-portfolio-dots';
    carousel.after(dots);
    if (items.length <= 1) return;

    let current = items.findIndex(item => item.classList.contains('is-active'));
    if (current < 0) current = 0;

    const buttons = items.map((_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `${i + 1}. kép`);
      b.classList.toggle('is-active', i === current);
      b.addEventListener('click', () => show(i));
      dots.appendChild(b);
      return b;
    });

    function show(idx) {
      items[current].classList.remove('is-active');
      buttons[current].classList.remove('is-active');
      current = idx;
      items[current].classList.add('is-active');
      buttons[current].classList.add('is-active');
    }

    addCarouselArrows(carousel, d => show((current + d + items.length) % items.length));
    onSwipe(carousel, dir => show((current + dir + items.length) % items.length));
  });
})();

/* ═══════════════════════════════════════════════════════════════════
   STUDIO CAROUSEL
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  const track = document.getElementById('studio-car-track');
  if (!track) return;
  const STEP = 360;
  document.getElementById('studio-car-prev')?.addEventListener('click', () => {
    track.scrollBy({ left: -STEP, behavior: 'smooth' });
  });
  document.getElementById('studio-car-next')?.addEventListener('click', () => {
    track.scrollBy({ left: STEP, behavior: 'smooth' });
  });
})();


/* ═══════════════════════════════════════════════════════════════════
   STUDIO LIGHTBOX
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  const lb       = document.getElementById('studio-lightbox');
  const lbImg    = document.getElementById('studio-lb-img');
  const backdrop = document.getElementById('studio-lb-backdrop');

  function buildGroup(imgList) {
    const srcIndex = new Map();
    const imgs = [];
    Array.from(imgList).forEach(img => {
      if (!srcIndex.has(img.src)) {
        srcIndex.set(img.src, imgs.length);
        imgs.push(img);
      }
    });
    return { imgs, srcIndex };
  }

  /* termenként külön csoport: a nagyításban csak az adott terem képei között lehet lapozni */
  const roomGroups      = Array.from(document.querySelectorAll('.terem-sor'))
    .map(room => buildGroup(room.querySelectorAll('.room-shot img')));
  const portfolioGroups = Array.from(document.querySelectorAll('.fanni-portfolio-carousel'))
    .map(carousel => buildGroup(carousel.querySelectorAll('.fanni-portfolio-item img')));

  let activeGroup = roomGroups[0];
  let current = 0;

  /* ha a bélyegképnek van nagyobb felbontású párja (data-nagy), a nagyításban az látszik */
  const nagyKep = img => img.dataset.nagy || img.src;

  let visszaFokusz = null;   // bezáráskor ide kerül vissza a fókusz (billentyűzetes használat)

  function lbOpen(group, idx) {
    visszaFokusz = document.activeElement;
    activeGroup = group;
    current = idx;
    lbImg.src = nagyKep(group.imgs[idx]);
    lbImg.alt = group.imgs[idx].alt;
    lb.hidden = false;
    document.body.style.overflow = 'hidden';
    document.getElementById('studio-lb-prev').hidden = group.imgs.length <= 1;
    document.getElementById('studio-lb-next').hidden = group.imgs.length <= 1;
    document.getElementById('studio-lb-close').focus();
  }

  window.lbClose = function () {
    lb.hidden = true;
    if (document.getElementById('terem-nezet').hidden) document.body.style.overflow = '';   // a terem nézete mögött az oldal zárva marad
    lbImg.src = '';
    if (visszaFokusz && document.contains(visszaFokusz)) visszaFokusz.focus();
    visszaFokusz = null;
  };

  function lbStep(dir) {
    const imgs = activeGroup.imgs;
    current = (current + dir + imgs.length) % imgs.length;
    lbImg.src = nagyKep(imgs[current]);
    lbImg.alt = imgs[current].alt;
  }

  /* ajándékutalvány kinézetei: a kép koppintásra kiválaszt, a sarokban lévő
     nagyító gomb nyitja meg nagyban (telefonon a bélyegkép kicsi) */
  const giftGroup = buildGroup(document.querySelectorAll('.bk-gift-design img'));
  document.querySelectorAll('.bk-gift-zoom').forEach(btn => btn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const idx = giftGroup.srcIndex.get(btn.closest('.bk-gift-design').querySelector('img').src);
    if (idx !== undefined) lbOpen(giftGroup, idx);
  }));

  [...roomGroups, ...portfolioGroups].forEach(group => {
    group.imgs.forEach(img => img.addEventListener('click', () => {
      const idx = group.srcIndex.get(img.src);
      if (idx !== undefined) lbOpen(group, idx);
    }));
  });

  /* billentyűzettel is nagyítható: Tab-bal elérhető, Enterrel / szóközzel nyílik */
  function nagyithato(el, label, open) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', label);
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      open();
    });
  }
  roomGroups.forEach(group => group.imgs.forEach(img =>
    nagyithato(img, `${img.alt} – nagyítás`, () => lbOpen(group, group.srcIndex.get(img.src)))));
  /* a portfóliónál egyszerre egy kép látszik: a lapozó egésze kap fókuszt, és a látható képet nyitja meg */
  document.querySelectorAll('.fanni-portfolio-carousel').forEach((carousel, i) => {
    const group = portfolioGroups[i];
    const viewport = carousel.querySelector('.fanni-portfolio-viewport');
    const title = carousel.closest('.fanni-portfolio-col')?.querySelector('.fanni-portfolio-category-title')?.textContent || 'Portfólió';
    nagyithato(viewport, `${title} portfólió – a látható kép nagyítása`, () => {
      const img = carousel.querySelector('.fanni-portfolio-item.is-active img') || group.imgs[0];
      const idx = group.srcIndex.get(img.src);
      if (idx !== undefined) lbOpen(group, idx);
    });
  });

  document.getElementById('studio-lb-close').addEventListener('click', lbClose);
  backdrop.addEventListener('click', lbClose);
  document.getElementById('studio-lb-prev').addEventListener('click', () => lbStep(-1));
  document.getElementById('studio-lb-next').addEventListener('click', () => lbStep(1));
  onSwipe(lb, dir => { if (activeGroup.imgs.length > 1) lbStep(dir); });

  document.addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'ArrowLeft')  lbStep(-1);
    if (e.key === 'ArrowRight') lbStep(1);
  });
})();

