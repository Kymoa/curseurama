//! Dessine toute la collection avec le moteur de l'application et la range en planches WebP pour le site.
//!   atelier <collection> <site> [slug…]
//!   ATELIER_GRANDES=1 : refait seulement les grandes pièces
#[allow(dead_code)]
#[path = "../moteur-extrait/moteur/mod.rs"]
mod moteur;
/// Le même moteur, deux fois plus fin : pour les grandes pièces seulement, il est lent.
#[allow(dead_code)]
#[path = "../moteur-extrait/moteur_fin/mod.rs"]
mod moteur_fin;
#[allow(dead_code)]
#[path = "../moteur-extrait/roles.rs"]
mod roles;

use moteur::{CADRES, Fleche, Main, Moteur, Origine, Style, Toile, Variante, fichier::reduire, matiere::{Matiere, Retouche}};
use serde::Deserialize;
use serde_json::json;
use std::{fs, path::{Path, PathBuf}, sync::{Mutex, atomic::{AtomicUsize, Ordering}}, thread, time::Instant};

/// Côté d'une case : vignettes, pointeurs, grandes pièces.
const PETIT: usize = 96;
const MOYEN: usize = 256;
const GRAND: usize = 512;
/// « Travail en fond » : seul ce carré bouge, le reste est l'image fixe.
const ANNEAU: [usize; 3] = [128, 112, 128];

#[derive(Deserialize)]
struct Fiche {
    nom: String,
    slug: String,
    origine: Origine,
    couleurs: Vec<String>,
    profondeur: Option<f32>,
    motif: Option<[f32; 4]>,
}
struct Pack {
    fiche: Fiche,
    images: [Vec<u8>; 2],
}

impl Pack {
    fn lire(d: &Path) -> Self {
        let lire = |f: &str| fs::read(d.join(f)).unwrap_or_else(|e| panic!("{} {f} : {e}", d.display()));
        Self { fiche: serde_json::from_slice(&lire("pack.json")).expect("pack.json lisible"), images: [lire("fleche.png"), lire("main.png")] }
    }
    fn matiere(&self) -> Matiere {
        let f = &self.fiche;
        let r = Retouche { formes: roles::formes(&f.slug, f.origine), profondeur: f.profondeur.unwrap_or(1.0), motif: f.motif };
        Matiere::new(&self.images[0], &self.images[1], f.origine, r).unwrap_or_else(|e| panic!("{} : {e}", f.slug))
    }
    fn images(&self) -> [&[u8]; 2] {
        [&self.images[0], &self.images[1]]
    }
    /// Les quatre flèches et les deux mains en grand, dans les deux variantes.
    fn grandes(&self, moteur: &moteur_fin::Moteur) -> [Planche; 2] {
        use moteur_fin::{Fleche, Main, Style, Variante, fichier::reduire, matiere::{Matiere, Retouche}};
        let f = &self.fiche;
        let (fleche, main) = roles::formes(&f.slug, f.origine);
        let formes = (Fleche::TOUTES[fleche as usize], main.map(|m| Main::TOUTES[m as usize]));
        let r = Retouche { formes, profondeur: f.profondeur.unwrap_or(1.0), motif: f.motif };
        let m = Matiere::new(&self.images[0], &self.images[1], fin(f.origine), r).unwrap_or_else(|e| panic!("{} : {e}", f.slug));
        [Variante::Plein, Variante::Contour].map(|variante| {
            let mut p = Planche::new(3 * GRAND, 2 * GRAND);
            for k in 0..6 {
                let style = Style { variante, fleche: Fleche::TOUTES[k % 4], main: Main::TOUTES[k % 2] };
                p.case(&reduire(&moteur.dessiner(&m, style, if k < 4 { "normal" } else { "lien" }, 0.0), GRAND), GRAND, k);
            }
            p
        })
    }
    /// Le même rangement par teinte que l'application.
    fn teinte(&self) -> u32 {
        let (mut x, mut y, mut poids) = (0.0f32, 0.0, 0.0);
        for c in &self.fiche.couleurs {
            let n = u32::from_str_radix(c.trim_start_matches('#'), 16).expect("couleur");
            let [r, v, b] = [n >> 16, n >> 8 & 255, n & 255].map(|v| v as f32 / 255.0);
            x += r - (v + b) / 2.0;
            y += (v - b) * 0.866;
            poids += r.max(v).max(b) - r.min(v).min(b);
        }
        let angle = (y.atan2(x).to_degrees() + 15.0).rem_euclid(360.0) as u32;
        if poids < 0.9 { 1000 + angle } else { angle }
    }
}

fn fin(o: Origine) -> moteur_fin::Origine {
    if o == Origine::Plein { moteur_fin::Origine::Plein } else { moteur_fin::Origine::Contour }
}

struct Planche {
    large: usize,
    haut: usize,
    px: Vec<u8>,
}
impl Planche {
    fn new(large: usize, haut: usize) -> Self {
        Self { large, haut, px: vec![0; large * haut * 4] }
    }
    /// Pose un morceau (x, y, côté) de l'image `s` × `s` à la place donnée.
    fn poser(&mut self, image: &[u8], s: usize, [mx, my, c]: [usize; 3], x: usize, y: usize) {
        for l in 0..c {
            let (de, vers) = (((my + l) * s + mx) * 4, ((y + l) * self.large + x) * 4);
            self.px[vers..vers + c * 4].copy_from_slice(&image[de..de + c * 4]);
        }
    }
    fn case(&mut self, image: &[u8], s: usize, k: usize) {
        let n = self.large / s;
        self.poser(image, s, [0, 0, s], k % n * s, k / n * s);
    }
    fn ecrire(&self, f: &Path, qualite: f32) -> usize {
        let w = webp::Encoder::from_rgba(&self.px, self.large as u32, self.haut as u32).encode(qualite);
        fs::write(f, &*w).unwrap();
        w.len()
    }
}

const FORMES: [&str; 5] = ["normal", "aide", "lieu", "personne", "arriere-plan"];
const SEULS: [&str; 10] =
    ["texte", "precision", "ecriture", "indisponible", "vertical", "horizontal", "diagonale-1", "diagonale-2", "deplacer", "alternative"];

/// Les 32 cases d'une planche : cinq rôles à flèche × quatre flèches, deux mains, dix rôles seuls.
fn cases(variante: Variante) -> Vec<(&'static str, Style)> {
    let depart = Style { variante, ..Style::DEPART };
    let mut c = Vec::new();
    for role in FORMES {
        c.extend(Fleche::TOUTES.map(|fleche| (role, Style { fleche, ..depart })));
    }
    c.extend(Main::TOUTES.map(|main| ("lien", Style { main, ..depart })));
    c.extend(SEULS.map(|r| (r, depart)));
    c
}

/// Point actif et assise d'une forme, en centièmes de son côté : x, y, axe, bas, milieu du pied, largeur du pied.
fn assise(t: &Toile) -> [f32; 6] {
    let (n, px) = (160, reduire(t, 160));
    let plein = |x: usize, y: usize| px[(y * n + x) * 4 + 3] > 140;
    let (mut g, mut r, mut b) = (n, 0, 0);
    for y in 0..n {
        for x in (0..n).filter(|x| plein(*x, y)) {
            (g, r, b) = (g.min(x), r.max(x + 1), b.max(y + 1));
        }
    }
    let (mut p, mut q) = (n, 0);
    for y in b - 10..b {
        for x in (0..n).filter(|x| plein(*x, y)) {
            (p, q) = (p.min(x), q.max(x + 1));
        }
    }
    let c = |v: f32| (v / n as f32 * 1000.0).round() / 10.0;
    let u = |v: f32| (v / 80.0 * 1000.0).round() / 10.0;
    [u(t.point[0]), u(t.point[1]), c((g + r) as f32 / 2.0), c(b as f32), c((p + q) as f32 / 2.0), c((q - p) as f32)]
}

fn lettre(v: Variante) -> char {
    if v == Variante::Plein { 'p' } else { 'c' }
}

/// Les trois planches d'un pack pour une variante. Rend ses quatre vignettes.
fn pack(moteur: &Moteur, m: &Matiere, grand: Planche, slug: &str, variante: Variante, sortie: &Path, poids: &[AtomicUsize; 3]) -> Vec<Vec<u8>> {
    let v = lettre(variante);
    let (mut roles, mut anime) = (Planche::new(8 * MOYEN, 4 * MOYEN), Planche::new(6 * MOYEN, 6 * MOYEN));
    let mut vignettes = Vec::new();
    for (k, (role, style)) in cases(variante).into_iter().enumerate() {
        let t = moteur.dessiner(m, style, role, 0.0);
        let fixe = reduire(&t, MOYEN);
        roles.case(&fixe, MOYEN, k);
        match role {
            "normal" => vignettes.push(reduire(&t, PETIT)),
            "arriere-plan" => {
                let [ax, ay, c] = ANNEAU;
                for i in 0..CADRES {
                    let px = reduire(&moteur.dessiner(m, style, role, i as f32 / CADRES as f32), MOYEN);
                    let dehors = (0..MOYEN * MOYEN).filter(|j| !(ax..ax + c).contains(&(j % MOYEN)) || !(ay..ay + c).contains(&(j / MOYEN)));
                    assert!(dehors.into_iter().all(|j| px[j * 4..j * 4 + 4] == fixe[j * 4..j * 4 + 4]), "{slug} : l'anneau sort de son carré");
                    let k = style.fleche as usize * CADRES + i;
                    anime.poser(&px, MOYEN, ANNEAU, k % 12 * c, 3 * MOYEN + k / 12 * c);
                }
            }
            _ => {}
        }
    }
    let depart = Style { variante, ..Style::DEPART };
    for i in 0..CADRES {
        let px = reduire(&moteur.dessiner(m, depart, "chargement", i as f32 / CADRES as f32), MOYEN);
        // La flèche normale est déjà dans la grande planche : sa case sert au chargement à l'arrêt.
        if i == 0 {
            roles.case(&px, MOYEN, 0);
        }
        anime.case(&px, MOYEN, i);
    }
    for ((p, nom), total) in [(grand, "grand"), (roles, "roles"), (anime, "anime")].into_iter().zip(poids) {
        total.fetch_add(p.ecrire(&sortie.join(format!("{slug}-{v}-{nom}.webp")), if nom == "grand" { 86.0 } else { 80.0 }), Ordering::Relaxed);
    }
    vignettes
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (base, site) = (Path::new(&a[0]), PathBuf::from(&a[1]));
    let debut = Instant::now();
    let mut packs: Vec<Pack> = fs::read_dir(base).unwrap().flatten().filter(|e| e.path().is_dir()).map(|e| Pack::lire(&e.path())).collect();
    packs.sort_by_cached_key(|p| (p.teinte(), p.fiche.slug.clone()));
    let modeles = roles::MODELES.map(|m| packs.iter().find(|p| p.fiche.slug == m).expect("pack modèle"));
    let moteur = Moteur::new(modeles.map(|p| (p.images(), p.fiche.origine))).unwrap();
    let fins = moteur_fin::Moteur::new(modeles.map(|p| (p.images(), fin(p.fiche.origine)))).unwrap();
    let choisis: Vec<&Pack> = packs.iter().filter(|p| a.len() < 3 || a[2..].contains(&p.fiche.slug)).collect();

    let images = site.join("images");
    fs::create_dir_all(&images).unwrap();
    let grandes = std::env::var_os("ATELIER_GRANDES").is_some();
    let (suivant, poids) = (AtomicUsize::new(0), [const { AtomicUsize::new(0) }; 3]);
    let vignettes = Mutex::new(vec![vec![]; choisis.len()]);
    thread::scope(|s| {
        for _ in 0..10 {
            s.spawn(|| while let Some((i, p)) = { let i = suivant.fetch_add(1, Ordering::Relaxed); choisis.get(i).map(|p| (i, p)) } {
                let [plein, contour] = p.grandes(&fins);
                if grandes {
                    for (g, v) in [(plein, 'p'), (contour, 'c')] {
                        g.ecrire(&images.join(format!("{}-{v}-grand.webp", p.fiche.slug)), 86.0);
                    }
                    continue;
                }
                let m = p.matiere();
                let v = [(Variante::Plein, plein), (Variante::Contour, contour)].map(|(v, g)| pack(&moteur, &m, g, &p.fiche.slug, v, &images, &poids));
                vignettes.lock().unwrap()[i] = v.concat();
            });
        }
    });
    if grandes {
        return println!("{} grandes planches en {:.0?}", choisis.len() * 2, debut.elapsed());
    }
    let vignettes = vignettes.into_inner().unwrap();
    for k in 0..8 {
        let mut pl = Planche::new(10 * PETIT, choisis.len().div_ceil(10) * PETIT);
        vignettes.iter().enumerate().for_each(|(i, v)| pl.case(&v[k], PETIT, i));
        let n = pl.ecrire(&images.join(format!("vignettes-{}{}.webp", if k < 4 { 'p' } else { 'c' }, k % 4)), 84.0);
        println!("vignettes {k} : {} ko", n / 1024);
    }

    // Les silhouettes sont les mêmes pour tous les packs : une seule table suffit.
    let m = choisis[0].matiere();
    let assises = [Variante::Plein, Variante::Contour].map(|v| {
        let mut c = cases(v);
        c.push(("chargement", Style { variante: v, ..Style::DEPART }));
        c.into_iter().map(|(role, style)| assise(&moteur.dessiner(&m, style, role, 0.0))).collect::<Vec<_>>()
    });
    let fiches: Vec<_> = choisis.iter().map(|p| json!({ "s": p.fiche.slug, "n": p.fiche.nom, "c": p.fiche.couleurs })).collect();
    let donnees = json!({ "packs": fiches, "assises": { "p": assises[0], "c": assises[1] } });
    fs::write(site.join("donnees.js"), format!("// Écrit par l'atelier, ne pas modifier à la main.\nconst DONNEES = {donnees};\n")).unwrap();
    let ko = poids.map(|p| p.into_inner() / 1024);
    println!("{} packs en {:.0?} ; moyenne par planche : grand {} ko, rôles {} ko, animé {} ko ; total {} Mo",
        choisis.len(), debut.elapsed(), ko[0] / choisis.len() / 2, ko[1] / choisis.len() / 2, ko[2] / choisis.len() / 2, ko.iter().sum::<usize>() / 1024);
}
