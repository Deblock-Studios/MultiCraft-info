#!/usr/bin/env python3
"""Allège les vidéos et les GIF animés des mises à jour.

Pour chaque fichier de `updates/<dossier>/images/` et de
`updates/<dossier>/videos/` :

    1.mp4  ->  1.mp4.light.mp4    H.264, largeur max 1 280 px
               1.mp4.poster.webp  image d'arrêt (première seconde)
    2.gif  ->  2.gif.light.mp4    même chose, en boucle dans la page
               2.gif.poster.webp

Les originaux ne sont jamais modifiés. Le script ajoute `light` et `poster`
dans `updates/media.json`, sans toucher aux entrées des images : il tourne donc
après `optimize-updates-images.py`.

Une version légère déjà présente n'est pas refaite (option `--force` pour
tout refaire). C'est voulu : ffmpeg change d'une version à l'autre, et refaire
le travail donnerait un commit différent à chaque passage.

Dépendance : ffmpeg (paquet du système, ou `pip install imageio-ffmpeg`).

Usage : python3 scripts/optimize-updates-videos.py [--force]
"""
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPDATES = os.path.join(ROOT, 'updates')
MEDIA_JSON = os.path.join(UPDATES, 'media.json')

VIDEO_EXT = ('.mp4', '.webm', '.mov', '.m4v', '.ogv')
GIF_EXT = ('.gif',)
MAX_WIDTH = 1280
CRF = '28'


def find_ffmpeg():
    env = os.environ.get('FFMPEG')
    if env:
        return env
    found = shutil.which('ffmpeg')
    if found:
        return found
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:  # noqa: BLE001
        return None


def probe(ffmpeg, path):
    """Durée, dimensions et présence d'une piste son, lues dans la sortie de ffmpeg."""
    out = subprocess.run([ffmpeg, '-hide_banner', '-i', path],
                         capture_output=True, text=True).stderr
    duration = 0.0
    match = re.search(r'Duration:\s*(\d+):(\d+):(\d+\.?\d*)', out)
    if match:
        hours, minutes, seconds = match.groups()
        duration = int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    size = None
    match = re.search(r'Video:.*?,\s*(\d{2,5})x(\d{2,5})', out)
    if match:
        size = (int(match.group(1)), int(match.group(2)))
    has_audio = 'Audio:' in out
    return duration, size, has_audio


def run(command):
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip()[-400:] or 'ffmpeg a échoué')


def main():
    force = '--force' in sys.argv
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        print('ffmpeg introuvable : installe-le ou passe la variable FFMPEG.')
        return 1

    media = {}
    if os.path.exists(MEDIA_JSON):
        with open(MEDIA_JSON, encoding='utf-8') as fh:
            media = json.load(fh)

    sources = []
    for folder in sorted(os.listdir(UPDATES)):
        for sub in ('images', 'videos'):
            media_dir = os.path.join(UPDATES, folder, sub)
            if not os.path.isdir(media_dir):
                continue
            for name in sorted(os.listdir(media_dir)):
                # Ne pas reprendre les fichiers écrits par ce script.
                if name.endswith('.light.mp4') or name.endswith('.poster.webp'):
                    continue
                ext = os.path.splitext(name)[1].lower()
                if ext in VIDEO_EXT or ext in GIF_EXT:
                    sources.append((folder, sub, name, os.path.join(media_dir, name)))

    made = 0
    before = 0
    after = 0
    for folder, sub, name, path in sources:
        key = folder + '/' + sub + '/' + name
        light = path + '.light.mp4'
        poster = path + '.poster.webp'
        is_gif = os.path.splitext(name)[1].lower() in GIF_EXT
        try:
            duration, size, has_audio = probe(ffmpeg, path)
            scale = "scale='trunc(min(%d,iw)/2)*2':-2" % MAX_WIDTH
            if force or not (os.path.exists(light) and os.path.exists(poster)):
                command = [ffmpeg, '-y', '-loglevel', 'error', '-i', path,
                           '-vf', scale, '-c:v', 'libx264', '-crf', CRF,
                           '-preset', 'medium', '-pix_fmt', 'yuv420p',
                           '-movflags', '+faststart']
                # Le son des GIF n'existe pas ; une petite piste AAC suffit sinon.
                command += ['-c:a', 'aac', '-b:a', '64k'] if has_audio else ['-an']
                command.append(light)
                run(command)
                if os.path.getsize(light) >= os.path.getsize(path):
                    os.remove(light)
                    print('sans gain, gardé tel quel :', key)
                    continue
                stamp = min(1.0, duration / 2) if duration else 0
                run([ffmpeg, '-y', '-loglevel', 'error', '-ss', str(stamp),
                     '-i', path, '-frames:v', '1', '-vf', scale, poster])
                made += 1
                before += os.path.getsize(path)
                after += os.path.getsize(light) + os.path.getsize(poster)
            entry = media.get(key, {})
            entry['light'] = os.path.basename(light)
            entry['poster'] = os.path.basename(poster)
            if size:
                entry['w'], entry['h'] = size
            if is_gif:
                entry['loop'] = True
            media[key] = entry
        except Exception as exc:  # noqa: BLE001
            print('ERREUR', key, exc)

    # Nettoyage : une entrée dont le fichier a disparu n'a plus de sens, et les
    # fichiers écrits ici ne sont jamais des sources. Une référence light ou
    # poster cassée est retirée pour que la page garde l'original.
    cleaned = {}
    for key, entry in media.items():
        if key.endswith('.light.mp4') or key.endswith('.poster.webp'):
            continue
        folder = os.path.dirname(os.path.join(UPDATES, key))
        if not os.path.exists(os.path.join(UPDATES, key)):
            continue
        for field in ('light', 'poster'):
            if field in entry and not os.path.exists(os.path.join(folder, entry[field])):
                entry.pop(field)
        cleaned[key] = entry
    media = cleaned

    with open(MEDIA_JSON, 'w', encoding='utf-8') as fh:
        json.dump(media, fh, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
        fh.write('\n')

    print('vidéos et GIF : %d fichiers, %d allégés'
          % (len(sources), made))
    print('cette exécution : %.1f Mo -> %.1f Mo' % (before / 1048576, after / 1048576))
    return 0


if __name__ == '__main__':
    sys.exit(main())
