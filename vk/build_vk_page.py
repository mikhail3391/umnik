#!/usr/bin/env python3
"""Собирает vk.html — версию «Умника» для VK Игр с рекламой.

Берёт index.html (сборка VK Play без рекламы), ставит BUILD='yandex'
(ролики за награду) и первым делом в <head> вставляет VK Bridge и мост
vk/vk-ads-bridge.js, который подменяет SDK Яндекса рекламой ВК.

Запуск: python3 vk/build_vk_page.py <vk-bridge.min.js>
"""
import re
import sys

bridge_lib = open(sys.argv[1], encoding='utf-8').read()
shim = open('vk/vk-ads-bridge.js', encoding='utf-8').read()
html = open('index.html', encoding='utf-8').read()

html, n = re.subn(r"""(\bBUILD\s*=\s*)(['"])\w+\2""", r"\1'yandex'", html, count=1)
assert n == 1, 'не найден флаг BUILD'

inj = ('\n<script>/* VK Bridge (@vkontakte/vk-bridge, MIT) */\n'
       + bridge_lib.replace('</script', '<\\/script')
       + '\n</script>\n<script>\n' + shim + '</script>\n')
html, n = re.subn(r'(<meta\s+charset[^>]*>)', lambda m: m.group(1) + inj, html, count=1, flags=re.I)
assert n == 1, 'не найден <meta charset>'

with open('vk.html', 'w', encoding='utf-8') as fh:
    fh.write(html)
print('vk.html готов:', len(html), 'символов')
