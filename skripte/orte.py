"""Erzeugt public/orte.txt, die Ortsliste für Bildunterschriften.

Aufruf:  python3 skripte/orte.py <Ordner für Downloads>
Quelle:  GeoNames (https://www.geonames.org), Lizenz CC BY 4.0

Orte ab 5000 Einwohnern weltweit, in D, A, CH, LI und Südtirol ab 500.
Zeile: Name, Land, Breite und Länge in Tausendstel Grad, ungefährer Ortsradius in 100 m.
"""
import io, math, pathlib, sys, urllib.request, zipfile

BASIS = 'https://download.geonames.org/export/dump/'
FEIN = {'DE', 'AT', 'CH', 'LI'}
# Für diese Länder werden deutsche Namen großer Städte übernommen (Wien statt Vienna).
DEUTSCHE_NAMEN = '''DE AT CH LI IT FR ES PT GB IE NL BE LU DK SE NO FI PL CZ SK HU SI HR BA RS
ME AL MK GR BG RO TR CY MT EG TN MA US RU UA LT LV EE'''.split()
KEINE_ORTE = {'PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH'}

ablage = pathlib.Path(sys.argv[1])
ablage.mkdir(parents=True, exist_ok=True)

def zeilen(pfad, datei):
    ziel = ablage / pfad.replace('/', '_')
    if not ziel.exists():
        teil = ziel.with_suffix('.teil')
        urllib.request.urlretrieve(BASIS + pfad, teil)
        teil.rename(ziel)
    with zipfile.ZipFile(ziel) as z, z.open(datei) as f:
        for zeile in io.TextIOWrapper(f, 'utf-8', newline='\n'):
            yield zeile.rstrip('\n').split('\t')

orte = {}
for s in zeilen('cities500.zip', 'cities500.txt'):
    nr, name, lat, lon, code, land, admin2, einwohner = s[0], s[1], float(s[4]), float(s[5]), s[7], s[8], s[11], int(s[14] or 0)
    suedtirol = land == 'IT' and admin2 == 'BZ'
    if code in KEINE_ORTE or not (einwohner >= 5000 or land in FEIN or suedtirol):
        continue
    orte[nr] = [name, land, lat, lon, einwohner, suedtirol]

for land in DEUTSCHE_NAMEN:
    beste = {}
    for s in zeilen(f'alternatenames/{land}.zip', f'{land}.txt'):
        s += [''] * (8 - len(s))
        ort = orte.get(s[1])
        if s[2] != 'de' or not ort or s[6] == '1' or s[7] == '1' or not (ort[4] >= 100_000 or ort[5]):
            continue
        rang = (s[4] == '1', s[5] != '1')
        if s[1] not in beste or rang > beste[s[1]][0]:
            beste[s[1]] = (rang, s[3])
    for nr, (_, name) in beste.items():
        orte[nr][0] = name

ausgabe = sorted(
    (round(lat * 1000), round(lon * 1000), name.replace('\t', ' '), land, round(math.sqrt(ew) * 0.1))
    for name, land, lat, lon, ew, _ in orte.values()
)
text = '# Ortsdaten: GeoNames (geonames.org), CC BY 4.0, gekürzt und umgeformt\n'
text += ''.join(f'{n}\t{l}\t{a}\t{o}\t{r}\n' for a, o, n, l, r in ausgabe)
pathlib.Path(__file__).parent.parent.joinpath('public/orte.txt').write_text(text, 'utf-8')
print(len(ausgabe), 'Orte')
