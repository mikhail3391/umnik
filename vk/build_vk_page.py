#!/usr/bin/env python3
"""Собирает страницы «Умника» для площадок с рекламой из index.html.

index.html — сборка VK Play без рекламы. Скрипт ставит BUILD='yandex'
(ролики за награду) и сразу после <meta charset> вставляет мост,
который подменяет SDK Яндекса рекламой площадки:
  vk.html — VK Игры / ОК: VK Bridge + vk/vk-ads-bridge.js
  tg.html — Telegram: SDK Telegram + Adsgram + vk/tg-ads-bridge.js

Запуск: python3 vk/build_vk_page.py <vk-bridge.min.js>
"""
import re
import sys

bridge_lib = open(sys.argv[1], encoding='utf-8').read()
base = open('index.html', encoding='utf-8').read()
base, n = re.subn(r"""(\bBUILD\s*=\s*)(['"])\w+\2""", r"\1'yandex'", base, count=1)
assert n == 1, 'не найден флаг BUILD'


def esc(js):
    return js.replace('</script', '<\\/script')


def build(out, head):
    html, n = re.subn(r'(<meta\s+charset[^>]*>)', lambda m: m.group(1) + head, base, count=1, flags=re.I)
    assert n == 1, 'не найден <meta charset>'
    with open(out, 'w', encoding='utf-8') as fh:
        fh.write(html)
    print(out, 'готов:', len(html), 'символов')


vk_shim = open('vk/vk-ads-bridge.js', encoding='utf-8').read()
build('vk.html', '\n<script>/* VK Bridge (@vkontakte/vk-bridge, MIT) */\n' + esc(bridge_lib)
      + '\n</script>\n<script>\n' + esc(vk_shim) + '</script>\n')

tg_shim = open('vk/tg-ads-bridge.js', encoding='utf-8').read()
build('tg.html', '\n<script src="https://telegram.org/js/telegram-web-app.js"></script>\n'
      '<script src="https://sad.adsgram.ai/js/sad.min.js"></script>\n'
      '<script>\n' + esc(tg_shim) + '</script>\n')
