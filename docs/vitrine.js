"use strict";
/* La vitrine : un pack à la fois sur la tablette, ses 17 pointeurs dessous, toute la collection dans le rail.
   `e` est l'état voulu, `vu` ce qui est à l'écran : les images arrivent entre les deux. */
const { packs: PACKS, assises: ASSISES } = DONNEES;
const ROLES = ["Normal", "Lien", "Texte", "Précision", "Écriture", "Aide", "Indisponible", "Hauteur", "Largeur", "Diagonale gauche",
  "Diagonale droite", "Déplacer", "Chargement", "Travail en fond", "Alternatif", "Lieu", "Personne"];
const FLECHES = [["large", "Flèche large"], ["queue", "Flèche à queue"], ["biseau", "Flèche biseautée"], ["voile", "Flèche voile"]];
const MAINS = [["ronde", "Main ronde"], ["doigts", "Main à doigts"]];
const REMPLISSAGES = [["p", "plein", "Plein"], ["c", "contour", "Contour"]];
const NORMAL = 0, LIEN = 1, TEXTE = 2, CHARGEMENT = 12, FOND = 13;
/** Première case des rôles à flèche dans la planche des rôles, puis case des rôles seuls. */
const A_FLECHE = { 0: 0, 5: 4, 15: 8, 16: 12, 13: 16 };
const SEULS = { 2: 22, 3: 23, 4: 24, 6: 25, 7: 26, 8: 27, 9: 28, 10: 29, 11: 30, 14: 31 };
const CADRES = 18, DUREE_CADRE = 50;

const $ = id => document.getElementById(id);
const calme = matchMedia("(prefers-reduced-motion:reduce)");
const survol = matchMedia("(hover:hover) and (pointer:fine)");
const POSE = "cubic-bezier(.16,1,.3,1)";
const anime = (el, images, o) => el.animate(images, { easing: POSE, fill: "backwards", ...o, ...(calme.matches && { duration: 1, delay: 0 }) });
const creer = (parent, balise, classe = "", texte = "") => {
  const el = document.createElement(balise);
  if (classe) el.className = classe;
  if (texte) el.textContent = texte;
  parent.append(el);
  return el;
};
const sansAccent = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/* ── L'état, et son adresse : #holo/contour/voile/doigts ── */
const e = { i: 0, t: "p", f: 0, m: 0, r: NORMAL };
let vu = null;
function lireAdresse() {
  const [s, t, f, m, r] = decodeURIComponent(location.hash.slice(1)).split("/");
  const place = (liste, v, defaut) => { const k = liste.findIndex(x => x[0] === v); return k < 0 ? defaut : k; };
  const i = PACKS.findIndex(p => p.s === s);
  if (i < 0) return false;
  const role = ROLES.findIndex(x => sansAccent(x).replaceAll(" ", "-") === r);
  Object.assign(e, { i, t: t === "contour" ? "c" : "p", f: place(FLECHES, f, 0), m: place(MAINS, m, 0), r: Math.max(0, role) });
  return true;
}
function ecrireAdresse() {
  const mots = [PACKS[e.i].s, e.t === "p" ? "plein" : "contour", FLECHES[e.f][0], MAINS[e.m][0]];
  if (!duo(e.r)) mots.push(sansAccent(ROLES[e.r]).replaceAll(" ", "-"));
  // Certains navigateurs refusent trop de changements d'adresse à la suite : le pack doit changer quand même.
  try { history.replaceState(null, "", "#" + mots.join("/")); } catch {}
}
const duo = r => r === NORMAL || r === LIEN;

/* ── Les planches d'images ── */
const pretes = new Map();
const enRoute = new Map();
function planche(nom) {
  if (pretes.has(nom)) {
    const im = pretes.get(nom);
    pretes.delete(nom);
    pretes.set(nom, im);
    return Promise.resolve(im);
  }
  if (!enRoute.has(nom)) {
    const im = new Image();
    im.src = `images/${nom}.webp`;
    enRoute.set(nom, im.decode().then(() => {
      pretes.set(nom, im);
      // Les téléphones ont peu de mémoire : on ne garde que les dernières planches servies.
      if (pretes.size > 22) pretes.delete(pretes.keys().next().value);
      return im;
    }).finally(() => enRoute.delete(nom)));
  }
  return enRoute.get(nom);
}
const nomPlanche = (s, sorte) => `${PACKS[s.i].s}-${s.t}-${sorte}`;
const nomVignettes = s => `vignettes-${s.t}${s.f}`;
const duPack = s => Promise.all([planche(nomPlanche(s, "grand")), planche(nomPlanche(s, "roles"))]);

/** La place d'un rôle : planche, côté de la case, colonnes, numéro. */
function place(s, r) {
  if (r === NORMAL) return ["grand", 512, 3, s.f];
  if (r === LIEN) return ["grand", 512, 3, 4 + s.m];
  if (r === CHARGEMENT) return ["roles", 256, 8, 0];
  return ["roles", 256, 8, r in A_FLECHE ? A_FLECHE[r] + s.f : SEULS[r]];
}
/** Point actif et assise du rôle, de 0 à 1. */
function assise(s, r) {
  const k = r === LIEN ? 20 + s.m : r === CHARGEMENT ? 32 : r in A_FLECHE ? A_FLECHE[r] + s.f : SEULS[r];
  const [x, y, axe, bas, pied, large] = ASSISES[s.t][k].map(v => v / 100);
  return { x, y, axe, bas, pied, large };
}

/* ── Dessiner dans un canevas, à la finesse de l'écran ── */
function preparer(c, cote) {
  const n = Math.max(1, Math.round((cote || c.clientWidth) * Math.min(devicePixelRatio || 1, 3)));
  // Les deux côtés : un canevas neuf fait 300 × 150.
  if (c.width !== n || c.height !== n) c.width = c.height = n;
  const g = c.getContext("2d");
  g.clearRect(0, 0, n, n);
  g.imageSmoothingQuality = "high";
  return [g, n];
}
function peindre(c, s, r, cadre = -1, cote = 0) {
  const [sorte, cs, colonnes, k] = place(s, r);
  const im = pretes.get(nomPlanche(s, sorte));
  if (!im) return;
  const [g, n] = preparer(c, cote);
  const mvt = cadre >= 0 && pretes.get(nomPlanche(s, "anime"));
  if (mvt && r === CHARGEMENT) {
    g.drawImage(mvt, cadre % 6 * 256, Math.floor(cadre / 6) * 256, 256, 256, 0, 0, n, n);
    return;
  }
  g.drawImage(im, k % colonnes * cs, Math.floor(k / colonnes) * cs, cs, cs, 0, 0, n, n);
  if (mvt && r === FOND) {
    // Seul l'anneau tourne : un carré de 128 posé en (128, 112) dans une case de 256.
    const q = s.f * CADRES + cadre, u = n / 256;
    g.clearRect(128 * u, 112 * u, 128 * u, 128 * u);
    g.drawImage(mvt, q % 12 * 128, 768 + Math.floor(q / 12) * 128, 128, 128, 128 * u, 112 * u, 128 * u, 128 * u);
  }
}
function peindreVignette(c, i, s) {
  const im = pretes.get(nomVignettes(s));
  if (!im) return;
  const [g, n] = preparer(c);
  g.drawImage(im, i % 10 * 96, Math.floor(i / 10) * 96, 96, 96, 0, 0, n, n);
}

/** Fait pivoter un élément sur son axe ; il change d'image quand il se montre de profil. */
const tours = new WeakMap();
function tourner(el, changer, delay = 0) {
  if (calme.matches) return changer();
  const avant = tours.get(el);
  // Un tour déjà commencé repart de là où il en est.
  const depart = avant ? Math.abs(new DOMMatrix(getComputedStyle(el).transform).a) : 1;
  avant?.annuler();
  const aller = el.animate([{ transform: `scaleX(${depart})` }, { transform: "scaleX(.02)" }],
    { duration: Math.max(60, 260 * depart), delay, easing: "cubic-bezier(.55,0,.9,.5)", fill: "both" });
  const tour = { annuler() { tour.fini = true; aller.cancel(); tour.retour?.cancel(); } };
  tours.set(el, tour);
  aller.onfinish = () => {
    if (tour.fini) return;
    changer();
    aller.cancel();
    tour.retour = el.animate([{ transform: "scaleX(.02)" }, { transform: "none" }], { duration: 520, easing: POSE });
    tour.retour.onfinish = () => tours.delete(el);
  };
}

/* ── La scène ── */
const scene = $("scene"), plateau = $("plateau");
let groupe = null;

function disposer() {
  if (!groupe) return;
  const L = scene.clientWidth, H = scene.clientHeight, deux = groupe.pieces.length > 1;
  const grand = Math.min(H * .86, L * (deux ? .6 : .84), 620);
  // Dans une scène haute et étroite, la tablette remonte pour garder les pièces au milieu.
  const tab = Math.round(Math.min(H * .8, H * .55 + grand * .44));
  scene.style.setProperty("--tab", tab + "px");
  groupe.pieces.forEach((p, k) => {
    const c = k ? grand * .82 : grand, a = assise(vu, p.r), x = L / 2 + (deux ? (k ? .45 : -.42) * grand : 0);
    p.cote = c;
    p.el.style.cssText = `width:${c}px;height:${c}px;left:${x - a.axe * c}px;top:${tab + 1 - a.bas * c}px;transform-origin:${a.axe * 100}% ${a.bas * 100}%`;
    p.reflet.style.transformOrigin = `50% ${a.bas * 100}%`;
    p.reflet.style.transform = "scaleY(-1)";
    const large = a.large * c + c * .14;
    p.ombre.style.cssText = `left:${a.pied * c - large / 2}px;width:${large}px;top:${a.bas * c - 9}px`;
  });
}
function peindrePiece(p, cadre = -1) {
  peindre(p.face, vu, p.r, cadre, p.cote);
  peindre(p.reflet, vu, p.r, cadre, p.cote);
}
/** Le pack arrive d'un côté et pousse le précédent de l'autre ; `sens` 0 : il descend sur la tablette. */
function entrer(sens, delay = 0) {
  const ancien = groupe;
  if (ancien) {
    const de = getComputedStyle(ancien.el).transform;
    ancien.el.style.pointerEvents = "none";
    ancien.el.animate([{ transform: de, opacity: 1 }, { transform: `translateX(${-sens * 150}px)`, opacity: 0 }],
      { duration: calme.matches ? 1 : 380, easing: "cubic-bezier(.4,0,1,.7)", fill: "forwards" }).onfinish = () => ancien.el.remove();
  }
  const el = creer(plateau, "div", "lot-pieces");
  groupe = {
    el,
    pieces: (duo(vu.r) ? [NORMAL, LIEN] : [vu.r]).map(r => {
      const p = { r, el: creer(el, "div", "piece") };
      p.ombre = creer(p.el, "i");
      p.reflet = creer(p.el, "canvas", "reflet");
      p.face = creer(p.el, "canvas", "face");
      p.face.setAttribute("role", "img");
      p.face.setAttribute("aria-label", `${ROLES[r]}, ${PACKS[vu.i].n}`);
      return p;
    }),
  };
  disposer();
  groupe.pieces.forEach((p, k) => {
    peindrePiece(p);
    anime(p.el, [{ transform: sens ? `translateX(${sens * 220}px)` : "translateY(-70px)", opacity: 0 }, { opacity: 1, offset: .5 }, { transform: "none", opacity: 1 }],
      { duration: 1000, delay: delay + k * 110 });
  });
}

/* Au doigt, on fait glisser la vitrine pour changer de pack. */
let geste = null;
scene.addEventListener("pointerdown", v => {
  if (v.pointerType === "mouse" || !v.isPrimary) return;
  geste = { id: v.pointerId, x: v.clientX, t: v.timeStamp };
  scene.setPointerCapture(v.pointerId);
});
scene.addEventListener("pointermove", v => {
  if (geste?.id === v.pointerId && groupe) groupe.el.style.transform = `translateX(${(v.clientX - geste.x) * .7}px)`;
});
const lacher = v => {
  if (geste?.id !== v.pointerId) return;
  const dx = v.clientX - geste.x, vite = Math.abs(dx) / Math.max(1, v.timeStamp - geste.t) > .35;
  geste = null;
  if (v.type === "pointerup" && (Math.abs(dx) > 70 || vite && Math.abs(dx) > 20)) return voisin(dx < 0 ? 1 : -1);
  if (!groupe) return;
  const de = groupe.el.style.transform;
  groupe.el.style.transform = "";
  anime(groupe.el, [{ transform: de || "none" }, { transform: "none" }], { duration: 500 });
};
scene.addEventListener("pointerup", lacher);
scene.addEventListener("pointercancel", lacher);

/* ── Le nom : chaque mot monte à sa place ── */
function nommer(delay = 0) {
  const h = $("nom"), nom = PACKS[vu.i].n, mots = nom.split(" ");
  for (const vieux of h.children) {
    vieux.ariaHidden = "true";
    vieux.animate([{ opacity: 0, transform: "translateY(-14px)" }], { duration: calme.matches ? 1 : 220, fill: "forwards" }).onfinish = () => vieux.remove();
  }
  h.style.setProperty("--n", Math.max(nom.length, 9));
  h.style.setProperty("--m", Math.max(...mots.map(m => m.length), 6));
  const span = creer(h, "span");
  mots.forEach((m, k) => {
    if (k) span.append(" ");
    anime(creer(span, "b", "", m), [{ transform: "translateY(28px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 800, delay: delay + 120 + k * 80 });
  });
  document.title = `${nom} · Curseurama`;
}
function legender(r = null) {
  $("legende").textContent = r !== null ? ROLES[r]
    : duo(vu.r) ? `${FLECHES[vu.f][1]} et ${MAINS[vu.m][1].toLowerCase()}` : ROLES[vu.r];
}

/* ── Les réglages, l'écrin, le rail ── */
const bouton = (parent, nom, clic) => {
  const b = creer(parent, "button");
  b.type = "button";
  if (nom) b.ariaLabel = b.title = nom;
  b.onclick = clic;
  return b;
};
const remplissages = REMPLISSAGES.map(([t, , nom]) => {
  const b = bouton($("remplissage"), "", () => changer({ t }));
  b.textContent = nom;
  return b;
});
const forme = (parent, nom, r, n) => {
  const b = bouton(parent, nom, () => changer({ ...n, ...(!duo(e.r) && !(r === NORMAL && e.r in A_FLECHE) && { r }) }));
  return { b, r, n, c: creer(b, "canvas") };
};
const fleches = FLECHES.map(([, nom], f) => forme($("fleches"), nom, NORMAL, { f }));
const mains = MAINS.map(([, nom], m) => forme($("mains"), nom, LIEN, { m }));
const formes = [...fleches, ...mains];
const petits = ROLES.map((nom, r) => {
  const b = bouton($("ecrin"), nom, () => changer({ r }));
  const o = { b, r, c: creer(b, "canvas") };
  b.onpointerenter = v => { if (v.pointerType === "mouse") { survole = o; legender(r); animer(); } };
  b.onpointerleave = () => { if (survole === o) { survole = null; legender(); } };
  return o;
});
const rail = $("rail"), file = $("file"), lum = file.firstElementChild;
const wagons = PACKS.map((p, i) => {
  const b = bouton(file, p.n, () => changer({ i }));
  b.lang = "en";
  return { b, c: creer(b, "canvas") };
});
let survole = null;

function centrer(doux = true) {
  const b = wagons[e.i].b;
  lum.style.transform = `translateX(${b.offsetLeft + b.offsetWidth / 2}px)`;
  rail.scrollTo({ left: b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2, behavior: doux && !calme.matches ? "smooth" : "instant" });
}
// La molette fait avancer le rail, qui n'a pas d'autre sens.
rail.addEventListener("wheel", v => {
  if (Math.abs(v.deltaY) <= Math.abs(v.deltaX) || v.ctrlKey) return;
  v.preventDefault();
  rail.scrollLeft += v.deltaY * (v.deltaMode ? 30 : 1);
}, { passive: false });

/** Tout ce qui répond tout de suite, sans attendre les images. */
function repondre() {
  remplissages.forEach((b, k) => b.ariaPressed = REMPLISSAGES[k][0] === e.t);
  fleches.forEach((o, k) => o.b.ariaPressed = k === e.f);
  mains.forEach((o, k) => o.b.ariaPressed = k === e.m);
  petits.forEach(o => o.b.ariaPressed = o.r === e.r || duo(o.r) && duo(e.r));
  wagons.forEach((o, k) => { o.b.ariaPressed = k === e.i; o.b.tabIndex = k === e.i ? 0 : -1; });
  marquer();
  reperes();
  const c = PACKS[e.i].c, s = document.body.style;
  [c[0], c[2], c[3]].forEach((v, k) => s.setProperty("--c" + k, v));
}
/** Les repères glissent d'un choix à l'autre. */
function reperes() {
  const b = remplissages[e.t === "p" ? 0 : 1];
  $("remplissage").firstElementChild.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
  for (const [liste, k] of [[fleches, e.f], [mains, e.m]]) liste[k].b.parentElement.firstElementChild.style.transform = `translateX(${liste[k].b.offsetLeft}px)`;
}

/* ── Passer d'un état à l'autre ── */
let numero = 0;
function changer(n) {
  const i = e.i;
  Object.assign(e, n);
  repondre();
  ecrireAdresse();
  if (e.i !== i) centrer();
  montrer();
}
const voisin = d => changer({ i: (e.i + d + PACKS.length) % PACKS.length });

async function montrer() {
  const n = ++numero, but = { ...e };
  const attente = setTimeout(() => { if (n === numero) $("legende").textContent = "Le pack arrive…"; }, 500);
  try {
    vignettes(but);
    await duPack(but);
    if (n !== numero) return;
    clearTimeout(attente);
    const av = vu;
    vu = but;
    poser(av);
    setTimeout(() => { if (n === numero) avancer(but); }, 400);
  } catch {
    if (n === numero) $("legende").textContent = "Les images n’arrivent pas. Vérifie la connexion, puis choisis à nouveau le pack.";
  } finally {
    clearTimeout(attente);
  }
}
function poser(av) {
  const pack = !av || av.i !== vu.i, matiere = pack || av.t !== vu.t, change = r => matiere || (r === LIEN ? av.m !== vu.m : r in A_FLECHE && av.f !== vu.f);
  if (pack || (duo(av.r) ? NORMAL : av.r) !== (duo(vu.r) ? NORMAL : vu.r)) {
    // Au bout de la file, la flèche suivante revient au début sans changer de sens.
    const d = av ? vu.i - av.i : 0;
    entrer(!av ? 0 : pack ? (Math.abs(d) === PACKS.length - 1 ? -Math.sign(d) : Math.sign(d)) : vu.r > av.r ? 1 : -1, av ? 0 : 250);
  } else {
    groupe.pieces.filter(p => change(p.r)).forEach((p, k) => tourner(p.el, () => { disposer(); peindrePiece(p); }, k * 90));
  }
  if (pack) nommer(av ? 0 : 300);
  petits.filter(o => change(o.r)).forEach((o, k) => av ? tourner(o.c, () => peindre(o.c, vu, o.r), k * 25) : peindre(o.c, vu, o.r));
  if (matiere) formes.forEach((o, k) => { const f = () => peindre(o.c, { ...vu, ...o.n }, o.r); av ? tourner(o.c, f, k * 25) : f(); });
  legender(survole?.r);
  curseurs();
  animer();
}
/** Les vignettes du rail et de la collection suivent le remplissage et la flèche. */
let vignettesVues = "";
async function vignettes(s) {
  const nom = nomVignettes(s);
  if (nom === vignettesVues) return;
  await planche(nom);
  if (nom !== nomVignettes(e) || nom === vignettesVues) return;
  const premiere = !vignettesVues, g = rail.scrollLeft, d = g + rail.clientWidth;
  vignettesVues = nom;
  wagons.forEach((o, i) => {
    const visible = o.b.offsetLeft < d && o.b.offsetLeft + o.b.offsetWidth > g;
    if (premiere || !visible) peindreVignette(o.c, i, s);
    else tourner(o.c.parentElement, () => peindreVignette(o.c, i, s), Math.abs(i - e.i) * 25);
  });
  grille.forEach((o, i) => peindreVignette(o.c, i, s));
}
/** Prépare les deux voisins et l'autre remplissage, sauf en économie de données. */
function avancer(s) {
  if (navigator.connection?.saveData) return;
  const N = PACKS.length;
  for (const x of [{ ...s, i: (s.i + 1) % N }, { ...s, i: (s.i + N - 1) % N }, { ...s, t: s.t === "p" ? "c" : "p" }]) duPack(x).catch(() => {});
}

/* ── Les pointeurs animés : seulement sur la tablette ou sous la souris ── */
let boucle = 0;
const bouge = r => r === CHARGEMENT || r === FOND;
async function animer() {
  const voulu = () => !calme.matches && vu && (bouge(vu.r) || survole && bouge(survole.r));
  if (boucle || !voulu()) return;
  boucle = -1;
  try {
    await planche(nomPlanche(vu, "anime"));
  } catch {
    boucle = 0;
    return;
  }
  let dernier = -1, qui = null;
  const image = m => {
    const cadre = Math.floor(m / DUREE_CADRE) % CADRES, tuile = survole && bouge(survole.r) ? survole : null;
    if (qui && qui !== tuile) peindre(qui.c, vu, qui.r);
    qui = tuile;
    if (!voulu() || !pretes.has(nomPlanche(vu, "anime"))) {
      boucle = 0;
      if (voulu()) animer();
      return;
    }
    if (cadre !== dernier) {
      dernier = cadre;
      if (bouge(vu.r)) groupe.pieces.forEach(p => peindrePiece(p, cadre));
      if (tuile) peindre(tuile.c, vu, tuile.r, cadre);
    }
    boucle = requestAnimationFrame(image);
  };
  boucle = requestAnimationFrame(image);
}

/* ── La souris prend le curseur du pack ── */
const COTE = 48, crayon = document.createElement("canvas");
const jeu = ["image-set", "-webkit-image-set"].find(f => CSS.supports("cursor", `${f}(url("a.png") 2x) 1 1, auto`));
function curseur(r, repli) {
  const n = jeu ? COTE * 2 : COTE, [sorte, cs, colonnes, k] = place(vu, r), im = pretes.get(nomPlanche(vu, sorte)), a = assise(vu, r);
  if (!im) return repli;
  crayon.width = crayon.height = n;
  const g = crayon.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(im, k % colonnes * cs, Math.floor(k / colonnes) * cs, cs, cs, 0, 0, n, n);
  const url = `url("${crayon.toDataURL()}")`;
  return `${jeu ? `${jeu}(${url} 2x)` : url} ${Math.round(a.x * COTE)} ${Math.round(a.y * COTE)}, ${repli}`;
}
let attenteCurseurs = 0;
function curseurs() {
  if (!survol.matches) return;
  clearTimeout(attenteCurseurs);
  attenteCurseurs = setTimeout(() => {
    const s = document.documentElement.style;
    s.setProperty("--curseur", curseur(NORMAL, "auto"));
    s.setProperty("--curseur-lien", curseur(LIEN, "pointer"));
    s.setProperty("--curseur-texte", curseur(TEXTE, "text"));
    petits.forEach(o => o.b.style.cursor = curseur(o.r, "pointer"));
    groupe?.pieces.forEach(p => p.el.style.cursor = curseur(p.r, "auto"));
  }, 60);
}

/* ── Toute la collection ── */
const collection = $("collection"), chercher = $("chercher");
let grille = [];
function marquer() {
  grille.forEach((o, k) => k === e.i ? o.b.setAttribute("aria-current", "true") : o.b.removeAttribute("aria-current"));
}
function filtrer() {
  const mots = sansAccent(chercher.value).split(/\s+/);
  let n = 0;
  grille.forEach((o, i) => { const oui = mots.every(m => sansAccent(PACKS[i].n).includes(m)); o.b.hidden = !oui; n += oui; });
  $("vide").hidden = n > 0;
  $("vide").firstElementChild.textContent = `Aucun pack ne s’appelle « ${chercher.value.trim()} ».`;
}
function ouvrir() {
  if (!grille.length) {
    grille = PACKS.map((p, i) => {
      const b = bouton($("grille"), "", () => { collection.close(); changer({ i }); });
      const c = creer(b, "canvas");
      creer(b, "span", "", p.n).lang = "en";
      return { b, c };
    });
    marquer();
  }
  chercher.value = "";
  filtrer();
  collection.showModal();
  grille.forEach((o, i) => peindreVignette(o.c, i, e));
  grille[e.i].b.scrollIntoView({ block: "center" });
  // Au doigt, le clavier cacherait la moitié des packs : on ne l'ouvre pas d'office.
  (survol.matches ? chercher : grille[e.i].b).focus({ preventScroll: true });
}
$("tout").onclick = ouvrir;
$("tout").textContent = `Les ${PACKS.length} packs`;
$("fermer").onclick = () => collection.close();
chercher.oninput = filtrer;
chercher.onkeydown = v => {
  if (v.key !== "Enter") return;
  // Sans cela, la même touche rouvrirait la collection par le bouton qui reprend le focus.
  v.preventDefault();
  grille.find(o => !o.b.hidden)?.b.click();
};
$("vide").lastElementChild.onclick = () => { chercher.value = ""; filtrer(); chercher.focus(); };

/* ── Clavier, taille, départ ── */
addEventListener("keydown", v => {
  if (collection.open || v.altKey || v.ctrlKey || v.metaKey) return;
  const d = { ArrowRight: 1, ArrowLeft: -1 }[v.key];
  if (!d) return;
  v.preventDefault();
  const dansRail = rail.contains(document.activeElement);
  voisin(d);
  if (dansRail) wagons[e.i].b.focus({ preventScroll: true });
});
addEventListener("hashchange", () => { if (lireAdresse()) { repondre(); centrer(); montrer(); } });
if (survol.matches) addEventListener("pointermove", v => {
  document.querySelector(".mur").style.translate = `${(v.clientX / innerWidth - .5) * 5}vw ${(v.clientY / innerHeight - .5) * 4}vh`;
}, { passive: true });

let attenteTaille = 0;
new ResizeObserver(() => {
  disposer();
  cancelAnimationFrame(attenteTaille);
  attenteTaille = requestAnimationFrame(() => {
    reperes();
    centrer(false);
    if (!vu) return;
    groupe?.pieces.forEach(p => peindrePiece(p));
    petits.forEach(o => peindre(o.c, vu, o.r));
    formes.forEach(o => peindre(o.c, { ...vu, ...o.n }, o.r));
    wagons.forEach((o, i) => peindreVignette(o.c, i, e));
    if (collection.open) grille.forEach((o, i) => peindreVignette(o.c, i, e));
  });
}).observe(scene);

if (!lireAdresse()) e.i = Math.max(0, PACKS.findIndex(p => p.s === "aqua-purple-swirl"));
repondre();
centrer(false);
montrer();
document.fonts.ready.then(reperes);
[".tete", ".reglages", ".ecrin", ".rail"].forEach((s, k) =>
  anime(document.querySelector(s), [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 900, delay: 250 + k * 90 }));
