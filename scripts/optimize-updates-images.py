#!/usr/bin/env python3
"""Génère les vignettes WebP des images des mises à jour et `updates/media.json`.

Pour chaque image de `updates/<dossier>/images/`, deux copies WebP sont
écrites à côté du fichier, sans jamais modifier l'original :

    1.png  ->  1.png.480.webp    (grille)
               1.png.1280.webp   (image seule et zoom)

Une image plus petite que 1 280 px reçoit une copie à sa taille d'origine
(`1.png.1057.webp`) : le PNG reste sur le site, mais le visiteur reçoit le WebP.

`updates/media.json` donne la taille d'origine de chaque fichier (largeur et
hauteur, pour réserver la place avant le chargement) et la liste des variantes
écrites. `script.js` lit ce fichier pour construire le `srcset`.

Le script est idempotent : une variante déjà présente et plus récente que
l'original n'est pas refaite. Relancer après une nouvelle mise à jour suffit.

Dépendance : Pillow (`python3 -m venv .venv && .venv/bin/pip install pillow`).

Usage : .venv/bin/python scripts/optimize-updates-images.py
"""
import json
import os
import struct
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPDATES = os.path.join(ROOT, 'updates')
TARGETS = (480, 1280)
QUALITY = 84
VIDEO_EXT = ('.mp4', '.webm', '.mov', '.m4v', '.ogv')
IMAGE_EXT = ('.png', '.jpg', '.jpeg', '.webp', '.gif')


def is_variant(name):
    """Vrai pour les fichiers produits par ce script (1.png.480.webp)."""
    stem, ext = os.path.splitext(name)
    if ext.lower() != '.webp':
        return False
    parts = stem.rsplit('.', 1)
    return len(parts) == 2 and parts[1].isdigit()


def video_size(path):
    """Largeur et hauteur d'un MP4, lues dans les boîtes tkhd.

    Un fichier a une boîte par piste (vidéo, son). On garde la plus grande
    image plausible : la piste son n'a pas de dimension, et un décalage de
    lecture donne parfois des valeurs absurdes.
    """
    try:
        with open(path, 'rb') as fh:
            data = fh.read(400000)
    except OSError:
        return None
    best = None
    idx = data.find(b'tkhd')
    while idx >= 0:
        start = idx + 4
        if start + 4 <= len(data):
            # version+flags (4), puis les champs datés, puis la matrice.
            offset = start + 4 + (40 if data[start] == 1 else 28) + 8 + 36
            if offset + 8 <= len(data):
                width, height = struct.unpack('>II', data[offset:offset + 8])
                width >>= 16
                height >>= 16
                if 16 <= width <= 8000 and 16 <= height <= 8000:
                    ratio = width / height
                    if 0.2 <= ratio <= 5 and (best is None or width * height > best[0] * best[1]):
                        best = (width, height)
        idx = data.find(b'tkhd', idx + 4)
    return best


def to_webp_mode(frame):
    if frame.mode in ('RGB', 'RGBA'):
        return frame
    if frame.mode == 'P':
        return frame.convert('RGBA' if 'transparency' in frame.info else 'RGB')
    if frame.mode in ('LA', 'L'):
        return frame.convert('RGBA')
    if frame.mode == 'CMYK':
        return frame.convert('RGB')
    return frame.convert('RGB')


def main():
    media = {}
    files = []
    for folder in sorted(os.listdir(UPDATES)):
        images_dir = os.path.join(UPDATES, folder, 'images')
        if not os.path.isdir(images_dir):
            continue
        for name in sorted(os.listdir(images_dir)):
            path = os.path.join(images_dir, name)
            if not os.path.isfile(path):
                continue
            ext = os.path.splitext(name)[1].lower()
            key = folder + '/images/' + name
            if ext in VIDEO_EXT:
                size = video_size(path)
                if size:
                    media[key] = {'w': size[0], 'h': size[1], 'v': []}
                continue
            # Les fichiers produits par optimize-updates-videos.py ne sont pas
            # des images d'article : ni l'image d'arrêt, ni la vidéo allégée.
            if name.endswith('.poster.webp') or name.endswith('.light.mp4'):
                continue
            if ext not in IMAGE_EXT or is_variant(name):
                continue
            files.append((key, name, path))

    made = 0
    origin_bytes = 0
    variant_bytes = 0

    for key, name, path in files:
        try:
            with Image.open(path) as im:
                width, height = im.size
                entry = {'w': width, 'h': height, 'v': []}
                media[key] = entry
                # Une image animée (GIF) n'est pas redimensionnée : la copie
                # statique perdrait l'animation.
                if getattr(im, 'is_animated', False):
                    continue
                origin_size = os.path.getsize(path)
                # Taille d'origine comprise : une image plus petite que 1 280 px
                # a quand même sa copie WebP, bien plus légère que le PNG.
                targets = [target for target in TARGETS if width > target]
                if width < max(TARGETS) and width not in targets:
                    targets.append(width)
                for target in sorted(set(targets)):
                    new_height = max(1, round(height * target / width))
                    variant = path + '.' + str(target) + '.webp'
                    if os.path.exists(variant) and os.path.getmtime(variant) >= os.path.getmtime(path):
                        entry['v'].append([target, new_height])
                        variant_bytes += os.path.getsize(variant)
                        continue
                    frame = to_webp_mode(im)
                    frame.resize((target, new_height), Image.LANCZOS).save(
                        variant, 'WEBP', quality=QUALITY, method=6)
                    size = os.path.getsize(variant)
                    if size >= origin_size:
                        os.remove(variant)
                        continue
                    entry['v'].append([target, new_height])
                    origin_bytes += origin_size
                    variant_bytes += size
                    made += 1
        except Exception as exc:  # noqa: BLE001
            print('ERREUR', key, exc)

    # Les deux scripts remplissent le même fichier : on garde les champs écrits
    # par optimize-updates-videos.py (light, poster, loop), quel que soit l'ordre
    # des deux passages.
    media_path = os.path.join(UPDATES, 'media.json')
    previous = {}
    try:
        with open(media_path, encoding='utf-8') as fh:
            previous = json.load(fh)
    except (OSError, ValueError):
        previous = {}
    for key, old in previous.items():
        entry = media.get(key)
        if not entry:
            # Les vidéos du dossier videos/ ne passent pas par ce script : on
            # garde leur entrée tant que le fichier existe encore.
            if os.path.exists(os.path.join(UPDATES, key)):
                media[key] = old
            continue
        for field in ('light', 'poster', 'loop'):
            if field in old and field not in entry:
                entry[field] = old[field]

    with open(media_path, 'w', encoding='utf-8') as fh:
        json.dump(media, fh, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
        fh.write('\n')

    print('media.json : %d entrées, %d avec variantes'
          % (len(media), sum(1 for entry in media.values() if entry.get('v'))))
    print('cette exécution : %d variantes, %.1f Mo d\'origine -> %.1f Mo de WebP'
          % (made, origin_bytes / 1048576, variant_bytes / 1048576))


if __name__ == '__main__':
    sys.exit(main())
