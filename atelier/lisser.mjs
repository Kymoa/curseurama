// Prépare la copie fine du moteur : deux fois plus de points, et des bords lissés.
// Les images d'origine ne font que 128 points : agrandies, leurs bords ondulent.
import fs from "node:fs";
const base = process.argv[2];
const changer = (f, a, b) => {
  const t = fs.readFileSync(f, "utf8");
  if (t.split(a).length !== 2) throw new Error(`${f} : passage introuvable, le moteur a changé : ${a}`);
  fs.writeFileSync(f, t.replace(a, () => b));
};
changer(`${base}/mod.rs`, "pub const U: usize = 4;", "pub const U: usize = 8;");
const m = `${base}/matiere.rs`;
changer(m, "    let mut alpha = agrandir(&alpha, coin);", "    let mut alpha = flouter(agrandir(&alpha, coin));");
changer(m, "        agrandir(&encre, coin).iter().map(|e| 1.0 - e[0]).collect()",
  "        flouter(agrandir(&encre, coin)).iter().map(|e| ((0.5 - e[0]) * 4.0 + 0.5).clamp(0.0, 1.0)).collect()");
changer(m, "/// Distance de chaque point au plus proche", `/// Flou gaussien : efface les marches des images d'origine.
fn flouter(mut t: Vec<[f32; 1]>) -> Vec<[f32; 1]> {
    const R: usize = 18;
    let poids: Vec<f32> = (0..=2 * R).map(|i| (-(i as f32 - R as f32).powi(2) / (2.0 * 6.5 * 6.5)).exp()).collect();
    let total: f32 = poids.iter().sum();
    for (pas, saut) in [(1, C), (C, 1)] {
        let s = t.clone();
        for l in 0..C {
            for i in 0..C {
                let v: f32 = poids.iter().enumerate().map(|(k, w)| w * s[l * saut + (i + k).saturating_sub(R).min(C - 1) * pas][0]).sum();
                t[l * saut + i * pas] = [v / total];
            }
        }
    }
    t
}

/// Distance de chaque point au plus proche`);
