#!/usr/bin/env python3
"""Готовит файлы игры для APK.

Копирует веб-сборку (корень репозитория) в app/src/main/assets/game,
убирает подключение SDK Яндекс Игр и первым скриптом вставляет android-bridge.js,
который подменяет SDK (реклама — через Yandex Mobile Ads, сохранения — локально).
Иконки приложения делает из PNG 512×512.

Запуск: python3 android/prepare_web.py <корень_игры> <папка_android> <иконка.png>
"""
import os
import re
import shutil
import sys

SKIP_DIRS = {'.git', '.github', 'android', 'node_modules', '__pycache__', 'dist', 'build'}
SKIP_EXT = {'.py', '.md', '.zip', '.jks', '.keystore', '.apk', '.aab', '.psd'}

SDK_TAG = re.compile(
    r'<script[^>]*\bsrc\s*=\s*["\'][^"\']*(?:/sdk\.js|yandex\.ru/games/sdk)[^"\']*["\'][^>]*>\s*</script>\s*',
    re.I)


def copy_game(src, dst):
    if os.path.exists(dst):
        shutil.rmtree(dst)
    for root, dirs, files in os.walk(src):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith('.')]
        rel = os.path.relpath(root, src)
        for f in files:
            if f.startswith('.') or os.path.splitext(f)[1].lower() in SKIP_EXT:
                continue
            out = os.path.join(dst, rel, f)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            shutil.copy2(os.path.join(root, f), out)


def patch_index(path):
    with open(path, encoding='utf-8') as fh:
        html = fh.read()
    html, n = SDK_TAG.subn('', html)
    print(f'  убрано подключений SDK Яндекса: {n}')
    # Android-сборка = сборка Яндекса (с рекламой), только SDK подменён мостом.
    html, nb = re.subn(r"""(\bBUILD\s*=\s*)(['"])\w+\2""", r"\1'yandex'", html, count=1)
    print(f'  флаг BUILD выставлен в yandex: {bool(nb)}')
    bridge = '<script src="android-bridge.js"></script>'
    html, nh = re.subn(r'(<meta\s+charset[^>]*>)', r'\1\n' + bridge, html, count=1, flags=re.I)
    if not nh:
        html, nh = re.subn(r'(<head[^>]*>)', r'\1\n' + bridge, html, count=1, flags=re.I)
    if not nh:
        html = bridge + '\n' + html
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(html)


def make_icons(icon, res_dir):
    from PIL import Image
    img = Image.open(icon).convert('RGBA')
    sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
    for dens, px in sizes.items():
        d = os.path.join(res_dir, f'mipmap-{dens}')
        os.makedirs(d, exist_ok=True)
        img.resize((px, px), Image.LANCZOS).save(os.path.join(d, 'ic_launcher.png'))
    print(f'  иконки: {", ".join(sizes)}')


def main():
    game_root, android_dir, icon = sys.argv[1:4]
    assets = os.path.join(android_dir, 'app', 'src', 'main', 'assets', 'game')
    print('Копирую игру →', assets)
    copy_game(game_root, assets)
    index = os.path.join(assets, 'index.html')
    if not os.path.exists(index):
        sys.exit('Нет index.html в корне игры')
    shutil.copy2(os.path.join(android_dir, 'web', 'android-bridge.js'), os.path.join(assets, 'android-bridge.js'))
    patch_index(index)
    make_icons(icon, os.path.join(android_dir, 'app', 'src', 'main', 'res'))
    total = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(assets) for f in fs)
    print(f'Готово, файлов игры на {total / 1e6:.1f} МБ')


if __name__ == '__main__':
    main()
