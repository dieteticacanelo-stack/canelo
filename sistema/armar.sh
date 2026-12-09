#!/usr/bin/env bash
# Arma el sistema que se abre desde la web (public/sistema/app.html) a partir de la fuente.
# Las mejoras al sistema se hacen en sistema/fuente/lista_precios.html y después se corre este script.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp)"
python3 sistema/poner_conexion_web.py sistema/fuente/lista_precios.html "$tmp" >/dev/null
python3 sistema/poner_nube.py "$tmp" public/sistema/app.html
rm -f "$tmp"
