#!/usr/bin/env bash
# ── Téléchargement de la musique du site ──────────────────────────────────
#
#   ./scripts/download-music.sh "https://youtu.be/XH3ueF02l2A"
#
# Télécharge la meilleure piste audio avec yt-dlp, la découpe en 5 morceaux
# égaux dans /music/ et écrit /music/manifest.json.
#
# À lancer sur VOTRE ordinateur : YouTube refuse les machines sans compte
# (« Sign in to confirm you're not a bot »). Le script utilise donc les
# cookies de votre navigateur, déjà connecté.
#
# Dépendances : yt-dlp et ffmpeg (ffprobe).
#   macOS         brew install yt-dlp ffmpeg
#   Windows       winget install yt-dlp.yt-dlp Gyan.FFmpeg
#   Debian/Ubuntu sudo apt install yt-dlp ffmpeg
#
# Puis : git add music && git commit -m "Ajoute la musique du site" && git push
# ─────────────────────────────────────────────────────────────────────────
set -euo pipefail

URL="${1:-https://youtu.be/XH3ueF02l2A}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/music"
NAME="pixel-christmas-march"
PARTS=5
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

command -v yt-dlp >/dev/null || { echo "yt-dlp est introuvable. Voir l'en-tête du script." >&2; exit 1; }
command -v ffmpeg >/dev/null || { echo "ffmpeg est introuvable. Voir l'en-tête du script." >&2; exit 1; }
command -v ffprobe >/dev/null || { echo "ffprobe est introuvable (paquet ffmpeg)." >&2; exit 1; }

mkdir -p "$OUT"
rm -f "$OUT/$NAME"-*.m4a "$OUT/manifest.json"

echo "→ Téléchargement de la meilleure piste audio…"
# « bestaudio » : la meilleure piste offerte par YouTube (Opus ~160 kbit/s ou
# AAC 128 kbit/s). On garde le conteneur d'origine, sans réencodage.
yt-dlp \
  --cookies-from-browser chrome \
  -f "bestaudio[ext=m4a]/bestaudio" \
  --extract-audio --audio-format m4a --audio-quality 0 \
  -o "$TMP/source.%(ext)s" \
  "$URL"

SRC="$(ls "$TMP"/source.* | head -n 1)"
DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC")"
echo "→ Durée : ${DUR}s — découpage en $PARTS morceaux."

# Découpage exact : chaque morceau va de i/5 à (i+1)/5 de la durée.
# -c copy : aucun réencodage, la qualité téléchargée est conservée.
for i in $(seq 0 $((PARTS - 1))); do
  START="$(awk -v d="$DUR" -v i="$i" -v n="$PARTS" 'BEGIN { printf "%.3f", d * i / n }')"
  LENGTH="$(awk -v d="$DUR" -v n="$PARTS" 'BEGIN { printf "%.3f", d / n }')"
  N=$((i + 1))
  # -ss avant -i : saut rapide, sans décoder. -t : durée du morceau (pas
  # l'instant de fin, qui serait relatif au début du fichier entier).
  ffmpeg -v error -y -ss "$START" -i "$SRC" -t "$LENGTH" \
    -vn -c:a copy -avoid_negative_ts make_zero \
    "$OUT/$NAME-$N.m4a"
  echo "   $NAME-$N.m4a  (début ${START}s, ${LENGTH}s)"
done

# Manifeste : liste des morceaux, dans l'ordre de lecture.
{
  printf '{\n  "title": "Pixel Christmas March",\n  "parts": [\n'
  for i in $(seq 1 "$PARTS"); do
    COMMA=","
    [ "$i" -eq "$PARTS" ] && COMMA=""
    printf '    "/music/%s-%s.m4a"%s\n' "$NAME" "$i" "$COMMA"
  done
  printf '  ]\n}\n'
} > "$OUT/manifest.json"

echo "→ Terminé : $(du -sh "$OUT" | cut -f1) dans music/."
echo "  Commit et push, puis rechargez le site."
