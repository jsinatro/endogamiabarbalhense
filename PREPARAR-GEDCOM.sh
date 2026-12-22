#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p entrada
if [ "$#" -gt 0 ]; then
    exec python3 preparar_gedcom_publico.py "$@"
fi

master=""
if command -v zenity >/dev/null 2>&1; then
    master=$(zenity --file-selection --title="Selecionar GEDCOM mestre privado" --file-filter="GEDCOM | *.ged *.gedcom" 2>/dev/null) || exit 0
elif command -v kdialog >/dev/null 2>&1; then
    master=$(kdialog --getopenfilename "$HOME" "*.ged *.gedcom|GEDCOM" --title "Selecionar GEDCOM mestre privado") || exit 0
else
    printf "Caminho do GEDCOM mestre privado: "
    IFS= read -r master
fi
[ -n "$master" ] || exit 0
exec python3 preparar_gedcom_publico.py "$master" entrada/gedcom-publico.ged
