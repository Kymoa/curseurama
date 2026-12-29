# Refait les images du site à partir de l'application Curseurama, rangée dans le dossier voisin.
# Le moteur est extrait du dernier commit de l'application : ses fichiers ne sont pas touchés.
param([string]$Application = '', [string]$Collection = "$env:USERPROFILE\Curseurs\sources")
$ErrorActionPreference = 'Stop'
if (-not $Application) { $Application = Join-Path $PSScriptRoot '..\curseurama' }
function Test-Sortie { if ($LASTEXITCODE) { throw "Étape échouée (code $LASTEXITCODE)" } }

$atelier = Join-Path $PSScriptRoot 'atelier'
$extrait = Join-Path $atelier 'moteur-extrait'
$archive = Join-Path ([IO.Path]::GetTempPath()) "curseurama-moteur-$PID.zip"
if (Test-Path $extrait) { Remove-Item $extrait -Recurse -Force }
git -C $Application archive --format=zip "--output=$archive" HEAD src/moteur src/roles.rs; Test-Sortie
Expand-Archive $archive $extrait
Remove-Item $archive
Move-Item "$extrait\src\*" $extrait
Remove-Item "$extrait\src"
Copy-Item "$extrait\moteur" "$extrait\moteur_fin" -Recurse
node (Join-Path $atelier 'lisser.mjs') "$extrait\moteur_fin"; Test-Sortie
cargo run --release --manifest-path "$atelier\Cargo.toml" -- $Collection (Join-Path $PSScriptRoot 'docs'); Test-Sortie
