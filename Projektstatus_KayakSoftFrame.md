# Kayak Soft-Frame – Projektstatus

**Stand: Freitag, 11.12.2026 — v6c (= v6a, Rückmeldung OBS → Panel jetzt Standard, am Panel mit Ontime bestätigt; aus mit `KAYAK_OBS_FEEDBACK=0`; Diagnose `KAYAK_OBS_DEBUG=1`). Stand 12.11.: v6a (= v6 + Rückmeldung OBS → Panel für P/P, `KAYAK_OBS_FEEDBACK=1`, nur im Test mit simuliertem OBS). Stand 30.10.: v6 (= v5zd + Tasten-Beschriftung `kayak-labels.js`; Beschriftung noch nicht am Panel getestet). Stand 24.10.: FINALE VERSION v5zd (README EN/DE aktualisiert, Batterie/SSD-Tausch am Panel folgt) — v5zd (Save/Load mit gemeldetem App-Namen) auf v5zc (Versuch M/E-Tally, nur mit KAYAK_ME_TALLY) auf v5zb (Encoder-Empfindlichkeit) auf v5za (Clip Low/Hi = Luma Min/Max) auf v5z (TFT-Werte absolut/proportional nach OBS + Rückmeldung OBS → TFT; braucht das neue kayak-obs-standard.js). Vorher: 23.10. v5y (TFT-Zahlenwerte inkl. Twist + Save/Load Application), 14.10. v5v (Tastenklick aus). 12.10.: v5u + kayak-obs-standard.js. P/P und M/E1–3 laufen komplett mit OBS (am Panel bestätigt):
M/E-Tasten, PST, CUT, AUTO, Hebel, Blendzeit über Source Switcher `M_E1_PGM`–`M_E3_PGM`, Vorschau über `M_E1_PVW`–`M_E3_PVW`
(Multiview). M/E-Taste n = n-te Quelle der Switcher-Liste. M/E1–3 liegen auf P/P-Taste 13–15 (Szenen „M/E1–3“).
Start: `node kayak-softframe-v5u.js` (M/Es per Standard an, `KAYAK_MES=3`; ersetzt `KAYAK_CFG31="26,27,28,29=84"`).
OBS-Anbindung wählbar: `KAYAK_OBS_MODULE=NAME` → `kayak-obs-NAME.js`. Nächste Themen: Feinschliff (Thomas), dann
JLCooper/Contour/CasparCG/OGraf; nach 19.10. echter Frame (Lizenz, Save-Mitschnitt, Tally-Farben M/E, TFT-Werte).**

> Hinweis: Auf dem Mac (OneDrive) liegt ein Stand vom Samstag (v7) mit Fahrplan und CasparCG-Notizen.
> Dieser Stand hier ist neuer und enthält die Punkte daraus (Abschnitt 8). Beim Zusammenführen diesen Stand nehmen.

---

## 1. Ergebnis von heute (05.10.) in Kürze

- **Tastenfarben stimmen jetzt wie am echten Frame:** PGM rot, PST hell (XBar Tally = Red Light).
  Während AUTO/Hebel-Blende wird auch die PST-Quelle rot, danach tauschen PGM/PST.
- **Szenen-Namen:** Das Soft-Frame liefert eine geänderte `appli.ini` aus: Eingänge 1–96 heißen
  `Sz01`–`Sz96` (4 Zeichen) bzw. `Szene 01`–`Szene 96` (8 Zeichen). Das Panel zeigt sie an.
- **Tastenzuordnung am Panel geändert:** PGM/PST-Tasten 1–24 = Szenen 1–24 (mit Shift-Ebene).
  Tastencode = Szenennummer (01 = Sz01 … 18 = Sz24). Funktioniert inkl. Shift (Test WellDone1).
- **Blinken/UNCAL** durch asynchrone Quellen beseitigt (Statusbits werden vom Soft-Frame bereinigt).
- Blendenhebel mit Totzone, AUTO, CUT – alles mit eigenem Mischzustand im Soft-Frame.
- **Nachmittag (Mitschnitte am echten Frame → v3s…v3v):** Blendzeit AUTO und Key 1–4 (Trans Rate),
  Key-Delegate, Key-Bus, Wipe-Pattern 1/2 (TFT), Key CUT / Key MIX, Next Transition, Transitions-Typ.
  **Am Panel mit v3v bestätigt (14:24):** PGM-Bus, PST-Bus, Key-Delegate, Key-Bus, Blendzeit, Key CUT, Key MIX,
  Next Transition, Wipes, CUT/AUTO/Blendenhebel.

---

## 2. Die wichtigste Erkenntnis (02.10.): Unicast war unsichtbar

An einem normalen Switch-Port sieht Wireshark nur Broadcast/Multicast. Tastendrücke,
Anfragen/Antworten und TFTP laufen aber per **Unicast** zwischen Panel und Frame.
**Lösung: Port-Mirroring am Netgear GS105E.**

> ⚠️ Für jeden Referenz-Mitschnitt mit echtem Frame: IMMER mit Mirroring!

---

## 3. Das Protokoll (verifiziert)

### Adressen
| Gerät | IP | MAC |
|---|---|---|
| Panel (KayakCP-63) | 192.168.5.63 | e0:00:0d:4b:50:59 |
| Echter Frame (KAYAK_HD-60) | 192.168.5.60 | 00:e0:4b:42:16:f9 |
| Windows-Laptop, Adapter "Kayak" | .60 (als Soft-Frame) bzw. .1 (zum Mitschneiden) | b0:0c:d1:34:99:81 |
| Netgear GS105E | 192.168.5.250 | – |

Multicast: `239.0.0.0` (allgemein) und `239.168.5.60` (= 239 + letzte 3 Stellen der Frame-IP),
TTL 5. Unicast/Broadcast TTL 64.

### Ports
| Port | Richtung | Inhalt |
|---|---|---|
| 56629 | beide | Handshake (Multicast), Anfragen/Antworten + Tasten (Unicast), Zustandsstrom (Multicast 239.168.5.60) |
| 56631 | beide | Pings (Panel von 1026, Frame von 1025) |
| 56712 / 56713 | Panel→:56712, Frame→:56713 (von Port 1024) | Boot-Announce / Keepalive alle 5 s |
| 69 | Panel→Frame | TFTP: Panel lädt seine 12 Dateien vom Frame |
| 111 / 1003 | Panel→Frame | RPC Portmapper + Mount |

### Boot-Announce (Magic `35 dd 35 dd`, Typ in Byte 32–35)
- `02 01 03 01` = "wer ist da?" → volles Announce `8350` + `b507` (Broadcast)
- `02 01 02 01` = Keepalive → Antwort `03 01 82 00` (Unicast)
- `03 01 83 50` = Panel hat neu gebootet → Zustand zurücksetzen

### Handshake
ITry (`1b 00 3a 30 01 01 …`) → IAm (`2a 00 3f 27`) → nach 174 ms Confirm → Panel-Anfrage 0x04 →
Frame-Antwort 0x05 `0a 00 89 30 01 05 ef a8 05 3c 00 06` → Panel-Confirm (`25 00 3f 22`) → TFTP.

### Zustandspakete (Frame → Panel, Multicast 239.168.5.60)
```
[Länge 2 Byte LE = Gesamt-2] [Records …] [Trailer 2d 30 04 0a 01 35 00 00 00 00 + Nummer 4 Byte LE]
Record = Kopfbyte (Flags | Länge; Länge 0x1f = nächstes Byte ist die Länge) + Inhalt
```
| Record | Bedeutung |
|---|---|
| `87 00 01 01 [Code] 00 00 00` | PGM-Bus = Quelle |
| `87 00 01 02 [Code] 00 00 00` | PST-Bus = Quelle |
| `85 00 08 0b [Wert]` | Hebel-Rohwert |
| `85 00 08 0d [0..32767]` | Blendenposition |
| `87 00 08 31 06800000 / 02000000` | Blende läuft / Ruhe |
| `9f 44 00 18 00 02 [n] …` | Tally-Block n (68 Byte), siehe unten |
| `3f aa 00 22 11 01 a6 …` | Status-Array (Byte 5/6 = UNCAL-Lampen PGM/PST) |

### Tally-Blöcke (heute entschlüsselt) – entscheiden über die Tastenfarben
- Inhalt ab Kopf `00 18 00 02`: Byte 4 = Block-Nr., Byte 5–8 = **Eingangsmaske** (Bit 0 = Eingang 1),
  Byte 12/13 = Status, Byte 28 und 44 = Maske der internen RAM-Rekorder.
- Byte 12 untere Bits (`7d`/`fd`) = Quelle asynchron → Taste blinkt/UNCAL. Soft-Frame setzt sie auf 0.
- **Block 0** = PGM-Quelle (auf Sendung, rot). Ruhe: Form `00 04`. **Während einer Blende** schickt der
  echte Frame die Form `80 75` + `f8` + `ffffff0f` ("Blende läuft") → PST-Taste rot. Soft-Frame macht
  das ab v3p genauso (Hebel und AUTO); danach wieder Ruhe-Form, neue PST hell.
- **Block 1** muss **leer** bleiben. Befüllt (PGM-Maske) → Tasten springen zurück bzw. reagieren nicht.
- **Block 2** = PST-Quelle (Status `00 06`).
- Black (Code 00) / RAM-Rekorder: eigene Vorlage mit Status `80 7x`.

### Tasten (Panel → Frame, Unicast 56629)
```
06 00 25 00 01 [Reihe] [Code] [01 = gedrückt / 00 = losgelassen]
Reihe: 01 = PGM, 02 = PST
Code:  = Eingangsnummer der zugeordneten Quelle (seit Szenen-Zuordnung: 01..18 = Sz01..Sz24)
       00 = Black, 89/8a = interne Quellen (RAM-Rekorder)
Shift-Ebene: Panel schickt direkt den Code der geshifteten Quelle (z. B. 10..18 = Sz16..Sz24)
```
| Bedienelement | Panel sendet |
|---|---|
| CUT | `05 00 e4 00 08 06 00` |
| AUTO | `05 00 e4 00 08 05 00` |
| Blendenhebel | `06 00 a5 00 08 0b [Wert 2 Byte LE]`, Rohwert ca. 3100..32767 |
| Ziffernblock Ziffer | `06 00 25 1e 00 01 01 [Zahl]` (aktuelle Zahl, max. 2-stellig) → Frame: Unicast `06 00 85 1e 00 01 00 06` + Multicast-Record `1e 00 01 01 [Zahl]` |
| Ziffernblock Enter | `07 00 e6 1e 00 03 [Zahl] fe ff` (E-MEM/Register abrufen) – ab v3q im Log `[ZIFFERN] Enter -> …`, Andockpunkt für OBS/Companion |
| Ziffernblock CLEAR | `04 00 e3 1e 00 33` |

### Transitions-Ebenen ("Sel") – gemeinsame Nummerierung
`0` = Bkgd (Haupt-CUT/AUTO), `1/2` = Bkgd A/B, `3..6` = **Key 1..4**, `7` = 5. Ebene (unklar, evtl. FTB),
`0x0f` = Bkgd-Hilfsebene. On-Air-Maske `00 08 31 [u32]`: Bit n = Ebene n (Ruhe `02`, Bkgd-Blende `06 80`).

| Funktion | Panel sendet | Frame antwortet (Multicast) |
|---|---|---|
| Blendzeit (Trans Rate → AUTO/Key-Mix blinkt → Zahl) | `07 00 26 00 08 0a [Sel] [u16 Frames]` (jede Ziffer einzeln: 1, 10, 100) | ganze Tabelle `00 08 0a [Sel] [u16]`, Sel 0–31, Default 25 |
| E-MEM-Blendzeit (Trans Dur + E-MEM) | `06 00 25 1e 00 18 [u16]` | `1e 00 18 [u16]` + `1e 00 1e 00 00` – **nicht** die AUTO-Zeit! |
| Key CUT | `05 00 e4 00 08 06 [Sel 3..7]` | `00 08 0e [Sel] [Pegel 0/7fff]`, `00 08 31 [Maske]`, Tabelle `00 08 0f [Sel] 00=an/01=aus`, Tabelle `00 08 18` |
| Key MIX | `05 00 e4 00 08 05 [Sel 3..7]` | alle 60 ms: `00 08 0d 0000`, `00 08 0e [Sel] [Pegel]`, `00 08 31`, `00 08 18 [Sel] [Rest-Frames]`; am Ende + `0f`-Tabelle |
| Next Transition | `09 00 28 00 08 03 [u32 Maske]` (06 = Bkgd, 08/10/20/40 = Key 1–4) | `00 08 03 [Maske]` + Tabelle `00 08 04` |
| Transitions-Typ | `06 00 25 00 08 04 [Sel] [01/02/03]` (vermutl. Mix/Wipe1/Wipe2) | Tabelle `00 08 04 [Sel] [Typ]` + `00 08 1a 00` |
| Key-Delegate | `06 00 25 00 a0 26 [01/02/04/08] 00` (Key 1–4) | `00 a0 26 [Maske] 00` |
| Key-Gruppen-Abfrage | `05 00 24 00 [20..23] [50/13/84]` | alle Gruppen `00 [20..23,74,75] [01 Typ / 13 / 50 / 84]` |
| Key-Bus-Taste | `06 00 25 00 [20..23 = Key1..4] 02 [Code] 01` | `00 g 01 [Typ]`, `00 g 02 [Code]000000` (Source), `00 g 03 [Code]000000` (Fill), `00 a4 27/28/2a/2b` |
| Wipe-Pattern (TFT) | `06 00 25 00 [10 = Wipe1 / 11 = Wipe2] 01 [u16 Pattern]` | `00 g 01 [u16]`, `00 g 04 0d [13 Flags]` (Flag 5 = 00 bei Pattern 1–6, 29/2a, 3d–40, 47/48), `00 g 11/12/79/7d 00` |

Key-Bus: unbekannter Code (z. B. d8) wird vom echten Frame ignoriert – Soft-Frame genauso.

E-MEM/MaKe-Modus und Panel-Macros (1–96) laufen komplett im Panel, kein Verkehr zum Frame
(Mitschnitt EMEM_MaKe.pcapng, echter Frame). Idee: Panel-Macro ruft E-MEM auf → kommt als Enter beim Soft-Frame an.

### Adressen in Dateien (für späteren Adressbereichs-Wechsel)
- `appli.ini`: `ServerIP`/`ReportIP` = Panel-IP; `[Resources] VideoInput = 0-96,…`
- `state.bin`: Panel-IP 5×, einmal `192.168.5.80`
- ITry, Confirm, Boot-Announce enthalten die Frame-IP

---

## 4. Testaufbau

- Windows-11-Laptop, Adapter **"Kayak"**, Ordner `C:\Users\Wireshark\Desktop\Grass Valley Kayak`
- Netgear GS105E (192.168.5.250), Mirroring: Quelle = Frame-Port, Ziel = Laptop-Port
- Mitschnitt mit echtem Frame: Laptop `192.168.5.1`, kein Skript
- Test mit Soft-Frame: echten Frame vom Netz, Laptop `192.168.5.60`
- Nach jedem Wechsel echt ↔ Soft: **Panel neu starten** (ARP-Cache), nie zwei Geräte mit .60

Soft-Frame starten (frisches PowerShell-Fenster):
```
cd "C:\Users\Wireshark\Desktop\Grass Valley Kayak"
node .\kayak-softframe.js
```
Im Log: `Tally-Bloecke: Block0=bright, Block1=zero`, `appli.ini komplett gesendet (141852 Byte)`.

Test-Schalter (nur für Fehlersuche, gelten nur im aktuellen Fenster):
| Schalter | Wirkung |
|---|---|
| `$env:KAYAK_N0="v3f"` | alter Block 0 (PST rot) |
| `$env:KAYAK_N1="bright"` / `"v3f"` | Block 1 befüllt (Tasten springen zurück) |
| `$env:KAYAK_APPLI="orig"` | Original-appli.ini (alte Namen) statt Sz-Fassung |
| `$env:KAYAK_IDLE_LOOP="0"` | Ruhe-Strom des echten Frames abschalten |
| `$env:KAYAK_AUTO_MS="1000"` | Dauer AUTO |
| `$env:KAYAK_LEVER_MIN` / `KAYAK_LEVER_DEADBAND` | Hebel-Kalibrierung (3100 / 400) |

Zurücksetzen: `Remove-Item Env:KAYAK_*` oder neues Fenster.

---

## 5. Dateien (Windows-Ordner)

| Datei | Zweck |
|---|---|
| `kayak-softframe-v5d.js` + `kayak-obs.js` + `kayak-wipes.json` | **v5d = aktueller Stand** (Version 5: Quellen-Bearbeitung je Key + Keyer-Encoder) |
| `kayak-softframe-v5c.js` | v5c (ohne OPAC/GAIN/CLIP) |
| `kayak-softframe-v4l.js` | v4l (v4j Joystick-Reset, v4l Ebene 7 → Black) |
| `kayak-softframe-v4j.js` | v4j (FTB-Taste noch belegt) |
| `README.md`, `gitignore.txt` | GitHub-README (EN/DE, ohne Protokolldaten), .gitignore-Vorschlag |
| `kayak-softframe-v4h.js` | v4h (v4g Wipes, v4h Joystick-Format 2; DSK nur aktuelle Key-Quelle) |
| `kayak-softframe-v4f.js` | **v4f: v4e + Applikationsname „21Broadcast“ (`KAYAK_APPNAME`, „orig“ = alt)** |
| `Lesbar\` (aus dem Chat) | lesbare Kopien: softframe_data_lesbar.json, appli-aenderungen.diff, appli-Sz-Fassung.ini, appli-original.ini |
| `kayak-softframe-v4e.js` | **v4e: v4d + Joystick → Bild-im-Bild, DSK Show/Hide** |
| `kayak-softframe-v4d.js` | **v4d: v4c + Advanced Scene Switcher, OBS-Standardadresse 192.168.5.100** |
| `kayak-softframe-v4c.js` | **v4c = aktueller Stand: v3w + OBS-Anbindung, Hebel nach Tempo, Szenen 25–30 über interne Codes** (beide Dateien im selben Ordner) |
| `kayak-softframe-v4b.js` | v4b (Szenen nur 1–24) |
| `kayak-softframe-v4a.js` | v4a (Hebel noch per T-Bar, OBS-Fehler) |
| `kayak-softframe-v3w.js` | **Soft-Frame v3w – aktueller Stand** (= v3v + CUT/AUTO folgen Next Transition) |
| `kayak-softframe-v3v.js` | Soft-Frame v3v (v3s Blendzeit, v3t Keys, v3u Wipes, v3v Key CUT/MIX) |
| `kayak-softframe.js` | v3r (Vormittag + Ziffernblock) |
| `softframe_data.json` | Antworten, TFTP-Dateien (inkl. Sz-appli.ini + Sicherung des Originals), Tally-Vorlagen |
| `kayak-softframe-v3f.js` | Zwischenstand (PST rot) zum Vergleich |
| `kayak-softframe-v21.js` | Stand Freitag |
| `GV Dateien\appli.ini` | Sz01–Sz96-Fassung |
| `GV Dateien\appli-bak.ini` | **Original** (Sicherung) |
| `Wireshark\Soft3.pcapng` | Referenz echter Frame: alle Tasten, CUT, AUTO, Hebel |
| `Wireshark\BrightPST.pcapng` | Referenz echter Frame: PST-Tasten (PST hell) – Quelle der Tally-Vorlagen |
| `Wireshark\Ref1/Ref2.pcapng` | echter Frame, REF-/Signalwechsel |
| `Wireshark\Montag1–3, BrightPST2/3, Szenen1/2` | Soft-Frame-Tests heute |
| `Wireshark\WellDone1.pcapng` | **Soft-Frame v3n, alles ok inkl. Shift** |
| `Transition1/2, Key-Delegate, Wipe-PatternSelect, KeyCutMix` | Referenz echter Frame (Nachmittag) |

---

## 6. Verlauf heute (05.10.) – was jeweils die Ursache war

| Version | Symptom | Ursache / Lösung |
|---|---|---|
| v3 | rot/grün-Blinken bei Hebel am Anschlag | Hebel-Zittern → Totzone 400 |
| v3e | PGM1/2 blinken + UNCAL | asynchrone Quelle (REF an Eingang 1) → Statusbits bereinigt |
| v3f | PST rot statt hell | Block 0 in alter Form ("alles auf Sendung") |
| v3g | alles rot | Vorlage stammte aus Mitschnitt mit halb gezogenem Hebel |
| v3h/i | Tasten springen auf BLACK/15 zurück | Block 1 befüllt; RAM-Rekorder-Maske fest in Vorlage |
| v3k | Tasten reagieren gar nicht | Block 1 befüllt |
| v3n | alles ok, aber PST beim Blenden hell | Block 0 wie echter Frame, Block 1 leer, Block 2 wie echter Frame |
| **v3p** | **alles ok, PST beim Blenden rot** | Block 0 während Blende im "f8/ffffff0f"-Stil (wie echter Frame) |
| v3r | Blendzeit ohne Wirkung am echten Frame | `1e 00 18` ist die E-MEM-Blendzeit, nicht AUTO |
| v3s | – | AUTO-Blendzeit = `07 00 26 00 08 0a 00 [Frames]` (Transition2) |
| v3t/u/v | – | Key-Delegate/Bus, Wipes, Key CUT/MIX; **v3v am Panel bestätigt** (siehe Abschnitt 1) |
| v3v | CUT bei Next Transition = Key 1 schneidet trotzdem PST | Haupt-CUT/AUTO ignorierte Next Transition |
| **v3w** | **bestätigt (14:33)** | CUT/AUTO wirken auf die gewählte Ebene: BGD → PGM/PST-Tausch, Key n → nur Key n (AUTO mit AUTO-Blendzeit) |

---

## 7. Offene Punkte

- ~~E-Box-Timing "alles asynchron" (Sekunden-Takt `22 01 03 0d 00` fehlt im Soft-Frame)~~ → **nicht mehr nötig**:
  am Panel *Personality → Async Blinking = OFF* gesetzt, damit kein Blinken/UNCAL mehr.
- Noch unklar: Transitions-Typ (Bedeutung 01/02/03). Ebene 7 = BGD laut Thomas (Bedeutung des Pegels noch offen).
- Next Transition: **entweder BGD oder genau ein Key** (nie zusammen).
- Blendenhebel blendet nur Bkgd, auch wenn ein Key gewählt ist (Verhalten echter Frame ungeprüft).
- FTB (Fade to Black) und Black Preset im Transition-Bereich (Mitschnitt mit echtem Frame nötig).
- Keys 1–4 → später **CasparCG** (Mitschnitt mit echtem Frame für Keyer und Joystick nötig).
- Macros über den Ziffernblock.
- Eingangsanzahl: 4RU = 48 Eingänge; Frage, ob 96 (8RU) möglich ist – appli.ini kennt bereits 0–96.
- Log-Beschriftung: interne Quellen (89/8a) noch als "intern" angezeigt.
- **Tastenbelegung dauerhaft speichern (11.10. geklärt):**
  - Panel-OS = VxWorks (Telnet-Shell `->`; `devs`, `ll "/pfad"`, `copy "/datei"` = anzeigen; `ls -l` → Page Fault).
  - `appli_cp.ini` liegt **nicht im Flash**. `/appli/current/appli_cp.ini` (Treiber 15) ist eine virtuelle Datei,
    die das Panel aus dem **batteriegepufferten NV-RAM** erzeugt. **Batterie im Panel ist leer** (Meldung im Display)
    → Belegung geht beim Ausschalten verloren. **Zuerst Batterie tauschen** (Typ/Ort nicht im Handbuch → Panel öffnen,
    Knopfzelle oder NV-RAM-Baustein mit eingebauter Batterie; Foto an Claude).
  - Das Panel hat einen **eigenen TFTP-Server** (früher so geholt, siehe neuerlog.pcapng). Sicherung vom Mac:
    `tftp 192.168.5.63` → `binary` → `get /appli/current/appli_cp.ini appli_cp_backup.ini`.
    Einspielen (erst nach Batterietausch): `put appli_cp_neu.ini /appli/current/appli_cp.ini` (so macht es auch der Frame).
  - Panel-Menü **Save** (mit USB-Stick) schickt an den Frame: Name `21Broadcast`, Speicherort = Panel-IP + `/bd/appli/21Broadcast`
    (`/bd` = vermutlich USB-Stick), Befehl `e8 22 02 29`. Der echte Frame schreibt dann seine Dateien per TFTP ins Panel und
    meldet „fertig“ → Soft-Frame kennt die Antwort noch nicht, Panel wartet. **Mitschnitt Save mit echtem Frame nach 19.10.**
  - v5f: Soft-Frame nimmt TFTP-Schreiben an (Ordner `panel_store`) – wird vom Panel-Save aber nicht benutzt, schadet nicht.
- **Lizenzen (96 Eingänge):** am Panel unter Home → Install → System → Licenses (USB-Stick mit `sp_license.txt`
  oder Eintippen), danach System-Neustart. Gespeichert in 2 EEPROMs im **Frame**-Backplane → nur mit echtem Frame;
  Lizenzen sind an den Frame gebunden (Handbuch S. 172–173). Termin: nach 19.10.
- **M/E-Reihen (M/E1–3) senden nichts** (11.10., mit tcpdump geprüft: kein Paket vom Panel). Vermutlich meldet der
  Frame-Startzustand (Mitschnitt) diese M/Es nicht als vorhanden (Switcher-Typ/Lizenz). Nach 19.10.: Lizenz eintragen,
  M/E-Tasten am echten Frame prüfen, neuer Boot-Mitschnitt fürs Soft-Frame. `MEDelEnableMask` (Config → M/E DelMask,
  Bitmaske der Delegationsziele; früher 33554431, jetzt 16777215) ist nicht die Ursache.
  Mitschnitt MEs.pcapng (11.10.): Delegationstasten P/P, M/E1–3 → Panel sendet nichts, Lampen bleiben aus
  (bei Key/Wipe-Delegation kommt die Lampe erst nach Rückmeldung des Frames) → Panel sperrt die Tasten, weil die M/Es
  laut Startzustand fehlen. `85 4a [1..4] 02 ..` im Strom = Ruhe-Schleife des alten Frames, nicht vom Panel.
  **Thomas: keine Lizenzfrage, sondern Anzahl eingebauter M/E-Boards** (großer Frame ist weg). Kandidaten im Soft-Frame:
  (1) Objektliste (Antwort auf `04 00 63 23 00 01`) meldet schon M/E 0–3 + halbe M/E → nicht die Ursache;
  (2) **Systemtabelle `30 01 31`** (Antwort auf `04 00 63 30 01 31`), beginnt mit Schaltern `01…00…` → Hauptverdacht.
  **Nächster Schritt (12.10.):** Versuchsmodus im Soft-Frame, einzelne `00` per Umgebungsvariable auf `01`, nach jedem
  Panel-Neustart Lampen P/P, M/E1–3 prüfen.
  ✅ **GELÖST (12.10., v5i/v5j):** Aus der Panel-Software (x86-ELF ds0104.704, nicht gestrippt): Delegationstaste prüft
  `CSystem::MEAvailable(me)` = (me < Anzahl) und Flag. Systemtabelle `30 01 31`: Schalter 25–28 = M/E 0–3 vorhanden
  (Original 01 00 00 00), Schalter 29 unteres Halbbyte = Anzahl M/Es (Original 0x81 = 1). Dieselbe Tabelle steckt auch im
  Multicast-Anfangsstrom (~6 s) → muss dort mit ersetzt werden (v5i). Start: `KAYAK_CFG31="26,27,28,29=84"`.
  Ergebnis: Lampen P/P, M/E1–3 leuchten; Bus-Tasten kommen als `06 00 25 [M/E] 01 [Reihe] [Code] [01/00]`,
  M/E = 0 P/P, 1–3 M/E1–3 (v5j loggt `[M/E] …`, noch nicht an OBS). Nach Delegation fragt das Panel
  `05 00 24 [n] 20 13/84` (n: M/E2→01, M/E3→02, P/P→03). Telnet-Prüfung: `sysp = GetInstance__7CSystem()`,
  `cfg = *(sysp + 0x150)`, `d cfg + 0x6ef, 8, 1` (VxWorks: `p` und `s` sind belegt!). `KAYAK_RAW=1` zeigt alle Panel-Meldungen roh.
  ✅ **M/E → OBS (12.10., v5k–v5o, am Panel bestätigt):** Szenen „M/E1–3“ enthalten je einen Source Switcher (Exeldro)
  „M_E1–3“ (Muster `KAYAK_ME_SW`). Szenennummern: P/P 1–30, M/E1 31–60, M/E2 61–90, M/E3 91–120 (Position in der
  OBS-Szenenliste); diese Szenen stehen in der Liste des jeweiligen Switchers (sonst n-te Quelle). Umschalten per
  `TriggerHotkeyByName` (hotkeyName = Quellenname, contextName = Switcher). PGM = Schnitt, PST wird gemerkt,
  CUT `05 00 e4 [M/E] 08 06 00` = Schnitt, AUTO `…08 05 00` = Übergang des Switchers (vom Nutzer eingestellt, sonst
  fade) mit Blendzeit `07 00 26 [M/E] 08 0a 00 [Frames]` (Standard 25 = 1 s, `KAYAK_ME_RATE`); danach PGM↔PST tauschen.
  Hebel `06 00 a5 [M/E] 08 0b [u16]` (M/E-Hebel ab ~000C): Blende startet bei Mitte, Dauer = 2 × Zeit ab Anschlag.
  Bus-Lampen: Satz `[M/E] 01 01/02 [Code] 00 00 00` (v5o) → Tasten leuchten BRIGHT statt RED (Tally-Blöcke nur P/P).
  ✅ M/E-Vorschau (v5p–v5t): zweiter Switcher je M/E (`M_E{n}_PVW` oder `M_E{n}_PST`), folgt PST mit Schnitt, nach
  CUT/AUTO/Hebel die neue PST. Liegt in eigenen Szenen („M/E1–3 PVW“, Szene 121–123) im Multiview, nicht auf dem Panel.
  v5s: Fehler behoben (Kommentar verschluckte nach M/E-CUT Lampen/Vorschau). v5t: Taste n = n-te Quelle der
  Switcher-Liste (Szenen-Position führte zu Versatz um 1). v5u: `KAYAK_MES` (Standard 3).
  Dateien: `kayak-softframe-v5u.js`, `kayak-obs-standard.js` (alte `kayak-obs.js` nicht mehr benutzt).
  README (EN/DE) aktualisiert, ohne Datencodes.
  Tally-Farben M/E: bewusst nicht weiterverfolgt (Bus-Lampen nur BRIGHT, v5zc-Versuch ohne Wirkung, 24.10.).
- ✅ **Tastenklick aus (14.10., v5v, bestätigt):** Persönliche Einstellungen des Panels liegen in Objekt `21 05`
  (01 = Beeper, 03 = Tastenklick; Tabelle `CMpCpPersonalSettings::kwFuncCpPSet` in ds0104.704). Soft-Frame sendet 8 s nach
  dem Confirm `05 00 25 21 05 03 00` (Tastenklick aus). `KAYAK_KEYCLICK=on|off|keep` (Standard off),
  `KAYAK_BEEPER=on|off|keep` (Standard keep). Im TFT-Menü und im Sidepanel gibt es dafür keinen Schalter.
- **Sidepanel (14.10.):** verbindet sich direkt mit dem Panel (.63). Problem war die WLAN-Adresse des Laptops
  (192.168.178.63): Sidepanel meldet sich mit der Adresse der Haupt-Netzwerkkarte an → WLAN aus bzw. LAN-Metrik 1.
  Danach sofort verbunden. Sidepanel fragt beim Soft-Frame per TFTP `/ramdisk/version.txt` (nicht vorhanden, harmlos).
- **Panel-Datenträger sichern (geplant):** Dateien per Telnet/TFTP sichern, dann 1:1-Abbild (dd) auf Industrie-CF/IDE-DOM.

---

## 8. Fahrplan

1. ✅ CUT, AUTO, Blendenhebel – mit v3p am Panel bestätigt (PST rot während Blende, danach Tausch, neue PST hell)
2. ✅ Shift-Ebene (Szenen 17–24). ShiftShift am DD-1 vermutlich nicht möglich → ganz an den Schluss (nächste Woche)
   Ebenfalls zum Schluss (nächste Woche): **Beschriftungsstreifen** für die Tasten aus der OBS-Szenenliste drucken
   (Panel hat keine Tasten-Displays; Tastenabstand in mm nötig)
3. ✅ Ziffernblock (v3q, getestet) – Macros laufen im Panel
3a. ✅ Blendzeit, Delegates, Key-Bus, Key CUT/MIX, Next Transition, Wipes (v3v), CUT/AUTO nach Next Transition (v3w) – alles bestätigt
4. Eingangsanzahl / Szenen bis 96
5. **OBS-Anbindung** (obs-websocket v5) – **06.10. mit echtem OBS bestätigt: PGM, PST, CUT, AUTO, Blendenhebel (v4b)**
   - Panel: 15 Tasten × 2 (Shift) = **30 Szenen**; DD-1 hat keine frei belegbaren 2nd/3rd-Shift-Tasten (nur Kayenne XL).
     `kayak-obs.js` legt die ersten 30 OBS-Szenen (Reihenfolge der OBS-Liste, oben = 1) auf Eingang 1–30 (`KAYAK_OBS_SCENES`).
   - Frame-Lizenz nur 24 Eingänge: Shift+10…15 liegen auf internen Quellen. Codes (ShiftPST.pcapng):
     00 (Black) → Sz25, 90/91/92 (Col1–3) → Sz26–28, 99 (Col4/"Colt") → Sz29, f0 (Testbild) → Sz30.
     ✅ v4c, am Panel bestätigt (PGM/PST 1–30). Ändern: `$env:KAYAK_OBS_EXTRA="00=25,90=26,…"`.
   - TFT springt bei Col/Testbild ins Quellen-Menü = Panel-Funktion **Auto Menu** → abschalten mit
     **Home** + **Menu Lock** (Handbuch S. 145/434).
   - `appli_cp.ini` `[DefaultBusAssign]`: KEY1–15 = Tasten, KEY16 = Shift, **KEY17–31 = Shift-Ebene Taste 1–15**.
   - USB Save As mit Soft-Frame: legt nur leere Ordner an (Panel holt Inhalt vom Frame, vermutl. per NFS) →
     Test am echten Frame mit Mitschnitt offen.
   - **Blendenhebel:** OBS-Fehler – `SetTBarPosition` bewegt nur die Blende, nicht den T-Bar-Regler; beim Loslassen
     liest OBS den Regler (0) und bricht ab ("Manual transition cancelled", Programm springt zurück).
     v4b: ab 10 % Hebelweg normale Überblendung, Dauer aus Hebel-Tempo (150–5000 ms); Hebel zurück → zurückschneiden.
     `KAYAK_OBS_LEVER` = speed (Standard) / end / tbar.
   - Studio-Modus: PST = Vorschau, PGM = Programm (Schnitt), CUT = Übergang "Schnitt",
     AUTO = Fade mit Panel-Blendzeit (50–20000 ms), Hebel = T-Bar
   - Key 1–4 → Downstream-Keyer-Plugin (exeldro), DSK 1–4 = erste 4 Tabs: Key-Bus-Quelle wird als Szene
     eingetragen (`dsk_add_scene`), Key CUT/MIX = `dsk_select_scene` (leer = aus) mit `dsk_set_transition`
   - Schalter: `KAYAK_OBS_URL` (ws://127.0.0.1:4455), `KAYAK_OBS_PASS`, `KAYAK_OBS=0`, `KAYAK_DSK1..4`, `KAYAK_OBS_FADE`
   - ✅ Blendzeit Panel → OBS-Übergangsdauer bestätigt (06.10.)
   - **OBS-Adresse:** Standard `ws://192.168.5.100:4455` (Testaufbau), Heimstudio später `KAYAK_OBS_URL=ws://10.89.64.x:4455`.
   - **Advanced Scene Switcher** (v1.36.1 getestet): Soft-Frame schickt Vendor-Request `AdvancedSceneSwitcherMessage`
     mit Text `EMEM n` (Ziffernblock + Enter), `PGM n`, `PST n`, `CUT`, `AUTO`, `KEYk ON/OFF`. In ASS: Bedingung
     Websocket → „Anfrage wurde empfangen: EMEM 1“ (Regex möglich). ✅ 06.10. bestätigt.
     ASS 1.36.1 kennt `AdvancedSceneSwitcherVersion` nicht („No request was found by that name“) → gilt trotzdem
     als vorhanden. `AdvancedSceneSwitcherRunMacro` (Makro „EMEM n“ direkt) wird versucht, sonst nur Meldungen.
     ASS-Aktion „Websocket-Meldung senden“ erscheint im Log als `[ASS] Meldung von OBS: …`. Aus: `KAYAK_ASS=0`.
   - **Joystick/Positionier** (Log 06.10.): Panel `06 00 c5 00 [Gruppe] [Achse] [int16 Schritt]`, ca. alle 25 ms.
     Achse `14` = X (links −1/rechts +1), `15` = Y (runter −1/hoch +1), `17` = Twist (gegen Uhrzeiger bis −5,
     mit Uhrzeiger bis +5). Gruppe `10` = Joystick auf Wipe 1 delegiert. Beschleunigung macht das Panel selbst.
     v4e: verschiebt/skaliert per `SetSceneItemTransform` die oberste Quelle der **Vorschau-Szene**
     (`KAYAK_JOY_ITEM` = Quellenname), 8 px/Schritt (`KAYAK_JOY_PX`), Twist mit Uhrzeiger = größer, aus: `KAYAK_JOY=0`.
     Noch offen: Test am Panel, Rücksetzen auf Ausgangsposition.
   - **Downstream Keyer:** Key CUT = Übergang „Schnitt“, Key MIX = „Überblenden“ mit Key-Blendzeit;
     v4e setzt dafür zusätzlich den Show-/Hide-Übergang des DSK (die hätten sonst Vorrang). Im DSK „Tie“ aus lassen.
     Kein Fork nötig (alles über die vorhandenen Vendor-Requests).
   - **Applikationsname:** Frame meldet ihn im Record `23 00 01 [Länge] [Name]` (Antwort auf `04 00 63 23 00 01` und
     Anfangsstrom), dazu `Name`/`Path` in appli.ini. v4f ersetzt beim Laden „20230203 DUPLEX1-NORM“ → „21Broadcast“
     (Längenfelder angepasst). TFTP liefert nach Dateiname, Ordner egal. Test am Panel offen
     (Fallback: `KAYAK_APPNAME=21Broadcast_Standard`).
   - **Lizenz (24 Eingänge):** bleibt so – keine Umgehung. 30 Tasten + E-MEM/ASS reichen.
   - ✅ **Key 1–4 → Downstream Keyer** am Panel bestätigt (07.10.). Neue Key-Bus-Quelle: neue Szene eintragen,
     (falls Key an) umschalten, danach alle anderen Szenen aus dem DSK-Tab entfernen.
   - ✅ **Joystick** bestätigt. 2. Format (Joystick im PST-/Key-Bereich): `07 00 46 00 a1 02 [Achse] [int16]`,
     Achse `02` = X (±2), `03` = Y (±2), `04` = Twist (gegen Uhrzeiger +, bis ±10) → halbiert, Twist umgedreht.
   - **Wipes (v4g):** Panel-Transitions-Typ 01 Mix → „Überblenden“, 02/03 Wipe 1/2 → OBS-Übergang „Wischen“ (Luma Wipe,
     in OBS einmal anlegen). Pattern-Nummer → Luma-Bild über `kayak-wipes.json` („patterns“, „softness“, „invert“,
     „fallback“). Funktioniert, Tabelle wird noch befüllt.
   - **Move-Plugin (exeldro):** keine eigenen Websocket-Befehle; steuerbar nur indirekt (Filter ein/aus, Filter-Settings,
     Move als Übergang). Für Wipes nicht nötig.
   - **FTB (v4i):** Panel `06 00 25 00 08 07 00 02` (ein Paket pro Druck) → OBS-Schnellübergang „Schwarzüberblende“
     per `TriggerHotkeyByName` „OBSBasic.QuickTransition.3“ (`KAYAK_FTB`), Umschalten; ASS-Meldung `FTB ON/OFF`.
     DSK-Grafiken bleiben über dem Schwarz sichtbar. FTB-Lampe noch nicht (bräuchte Frame-Mitschnitt).
   - **Ebene 7 → „Black“ (v4k/v4l, ✅ bestätigt):** Key CUT/MIX der Ebene 7 schneidet/blendet das Programm auf die
     OBS-Szene „Black“ (Szene 97, `KAYAK_BLACK_SCENE`) und beim zweiten Druck zurück auf die vorherige Programm-Szene.
     MIX mit der Blendzeit von Ebene 7. Weg: Übergang setzen + `SetCurrentProgramScene` (wie PGM-Bus); Vorschau
     unberührt. v4k (Vorschau setzen + Trigger) lief nicht – OBS übernimmt die neue Vorschau verzögert.
     ASS-Meldung `BLACK ON/OFF`. **FTB-Taste dafür nicht mehr belegt** (wieder an: `KAYAK_FTB_KEY=1`).
   - **Version 5 – Quellen in der Vorschau-Szene bearbeiten (✅ 08.10. bestätigt):**
     - Key 1–4 (Delegate-Feld und Keyer-Subpanel schicken dasselbe) wählen die 1.–4. Quelle **von unten** in PST.
       Delegate Key 1 schickt kein `a0 26` – erkennbar an der Abfrage-Salve `05 00 24 00 [20..23] 50` für die
       drei anderen Keys (die fehlende Gruppe = delegierter Key; gilt für alle).
     - DPM-/Keyer-Regler (TFT-Digipots): `07 00 46 00 [a1..a4 = Key 1..4] [Untergruppe] [Achse] [int16]`.
       Untergruppe `02`: Achse `01` Size, `02` X, `03` Y, `04` Twist (Locate, ±2, Twist umgekehrt).
       Untergruppe `29`: Crop Edge, Achse `06` rechts, `07` links, `08` oben, `09` unten (Uhrzeiger + = mehr).
       Werte > 1 = Drehtempo. Key-Nummer steht in der Nachricht → Ziel ohne Delegate eindeutig.
     - OBS: `SetSceneItemTransform` (Position, Scale, cropLeft/Right/Top/Bottom); `KAYAK_SIZE_STEP` (0.01),
       `KAYAK_CROP_PX` (4). OBS kann Quellen per Fernsteuerung **nicht markieren** (keine Auswahl im UI).
     - Crop Soft (weiche Kanten) kann OBS nicht ohne Plugin; Codes noch nicht erfasst. TFT-Werte von OBS zurück
       ans Panel bräuchten einen Frame-Mitschnitt (Rückmelde-Records unbekannt).
     - Unbekannte Regler-Varianten erscheinen einmal pro Muster als `[REGLER] neu/unbekannt`.
   - **Wipe Normal/Reverse (09.10.):** nach jedem Wipe wird „Umkehren“ (luma_invert) automatisch umgeschaltet →
     nächster Wipe = Rückweg; Muster-/Typwechsel beginnt wieder normal. Aus: `"nr": false` / `KAYAK_WIPE_NR=0`.
   - **Bewusste Entscheidungen (10.10.):** Key-Lampen bleiben wie sie sind. Keine Rückmeldung OBS → Panel für PGM/PST:
     **das Panel gibt vor, was sichtbar ist** (Klicks in OBS werden nicht ans Panel gespiegelt).
   - **Nach den Ferien (echter Frame ab 19.10.):**
     1. Lizenz-Keys vom alten Mischer eintragen → 96 echte Eingänge (Keys sind meist an den Frame gebunden).
     2. Neuer Referenz-Mitschnitt (Mirroring): Panel-Start → softframe_data (appli.ini/state.bin u. a.) neu ziehen.
     3. TFT-Mitschnitt: Key 1 (+ Key 2) delegiert, Locate X/Y/Twist, Size, Crop R/L/T/B, OPAC/GAIN/CLIP drehen
        → Rückmelde-Records finden → echte Zahlenwerte aus OBS ins TFT.
     4. Danach: Shift 10–15 auf echte Eingänge 25–30 (EXTRA-Umleitung entfällt), Tally über Eingang 32.
     - **Keyer-Encoder (v5d):** `06 00 c5 00 [20..23 = Key 1..4] [Parameter] [int16]`. OPAC = `0d`;
       GAIN/CLIP je Key-Typ: `30/2f` (Key 1), `2d/2c` (Key 2, 3), `28/27` (Key 4).
       OBS: Filter an der Quelle (gilt in allen Szenen!): „Kayak Opacity“ (color_filter_v2, opacity 0..1),
       „Kayak Luma“ (luma_key_filter_v2: CLIP → luma_min, GAIN → luma_min_smooth umgekehrt). Werden beim ersten
       Drehen angelegt. `KAYAK_OPAC_STEP` (0.02), `KAYAK_LUMA_STEP` (0.005). Test am Panel steht aus.
   - **Joystick-Reset (v4j):** Panel `05 00 24 00 10 16 00` → 1. Druck: Quelle auf Lage vor der ersten Joystick-Bewegung,
     2. Druck: an Bildschirm anpassen (Seitenverhältnis, zentriert).
   - ✅ **Applikationsname „21Broadcast“** (v4f): Panel holt `/appli/21Broadcast/…`.
   - **ASS-Makros:** Einstellungsdatei mit E-MEM 1–99 (Bedingung „EMEM n“) erzeugt (`advss_EMEMs_1-99.txt`). (Plugin nicht auf Firmen-Mac → privat testen)
   - Noch nicht: Rückmeldung OBS → Panel (Klick in OBS ändert Panel nicht)
6. **CasparCG** (AMCP, Port 5250) für Keys 1–4
7. **Adressbereich 10.89.64.x** als eigener Schritt: Frame 10.89.64.2, Panel 10.89.64.50,
   Broadcast 10.89.64.255. Soft-Frame muss IPs/Multicast-Gruppe in allen Daten umschreiben,
   appli.ini mit ServerIP/ReportIP = Panel-IP ausliefern.

---

## 9. Widerlegt / nicht nochmal versuchen

- MAC-Adresse ist egal
- TTL, Timing, Windows vs. macOS, Firewall, Switch: nicht die Ursache
- Reines Abspielen echter Pakete reicht nicht – der Frame muss antworten
- Kurze Pakete aus Mitschnitten per UDP-Längenfeld zuschneiden (Ethernet-Füllbytes)
- Tally-Block 1 befüllen (bricht die Tasten)
- Tally-Vorlagen aus Mitschnitten mit laufender Blende verwenden

## 11. Echter Frame, 23.10.2026 (Mitschnitte boot_real, tft, tft_num) – v5w

Lizenzen (96 Inputs) gestrichen: nicht nötig, das Soft-Frame meldet die Input-Anzahl selbst.

**TFT-Zahlenwerte entschlüsselt (v5w setzt sie um, am Panel noch zu testen):**
- Drehgeber `07 00 46 00 [a1..a4] [Sub] [Achse] [int16]`: 1024 Einheiten = 1 Anzeigeeinheit (Sub 02: Achse 1 Size, 2 X, 3 Y, 4 Twist; Sub 29: Achse 6 rechts, 7 links, 8 oben, 9 unten).
- Zifferneingabe am TFT sendet den **Absolutwert**: `09 00 28 00 [a1..a4] [Sub] [Achse] [Float]` (Anzeigeeinheiten, Dezimalwerte gehen).
  Opacity/Clip: `06 00 25 00 [20..23] [Id] [u16]`, Id 0d = Opacity (0..4096 = 0..100 %), 30 = Clip Hi (−100..300 %), 2f = Clip Low (−200..200 %).
- Frame-Rückmeldung (Multicast, nur nach Änderungen, nicht beim Boot): Locate/Size als Float-Record (Länge 44) plus abgeleiteter Record (76), Crop als Record (56),
  Opacity/Clip als `85`-Records; Clip schickt zusätzlich Id 31 = (2(L+H)−2048)/3 und Id 32 = 2047−2L+2H.
- Crop-Bereich am Frame: oben/unten ±9, links/rechts ±16 (16:9).
- Twist (Z) = 4. Float im Locate-Record (Mitschnitt twist.pcapng), Zifferneingabe `09 00 28 00 a1 02 04 [Float]`. Offen: M/E-Tally-Farben (der Test-Frame hat keine M/Es, später an anderem Frame oder durch Ausprobieren), andere Keyer-Typen (Ids 2d/2c, 28/27).
**Save/Load Application (Mitschnitt saveload.pcapng, v5x, am Panel noch zu testen):**
- Save am Panel: Panel meldet Name (`39 23 00 01 ..`), Pfad (`3f 27 00 23 00 02 [IP] ..`) und startet mit `09 00 e8 22 02 29 [IP]`.
  Der **Frame** schreibt dann seine Dateien per TFTP-WRQ **ins Panel** (Port 69 des Panels; devices.ini, appli.ini, state.bin, pattmemo/usrwipes, keymem,
  TE-Effects, Playlist, TiM/E-Memos) und meldet je Datei per Unicast `22 02 2b [IP60] 00 [Name] [Nr] 00`. Abschluss `30 01 0a ..` und `22 02 2a` („storing done“);
  danach speichert das Panel seine eigenen Dateien (appli_cp.ini, state_cp.bin, MaKE-Memo, SatPanel Macros) lokal (IP63-Teil im Status).
- Load: Panel sendet `ff 42 00 22 02 20 [IP][IP] [Name] [Pfad] 03`, der Frame **holt** die Dateien per TFTP-RRQ (Meldung `22 02 22`), Abschluss `30 01 0b` + `22 02 21`;
  danach meldet sich das Panel neu an (`33 30 01 04`) und lädt appli.ini/state.bin und die übrigen Dateien vom Frame wie beim Boot.
- v5x baut beides nach (devices.ini/appli.ini/state.bin aus den eigenen Dateien, alle anderen leer). Abschalten: `KAYAK_SAVELOAD=0`.
- Zu prüfen: ob nach „Save“ + Neustart das Panel die gespeicherte appli_cp.ini wirklich wieder verwendet (Batterie leer!) bzw. nach dem Boot ein „Load“ nötig ist.
- Umschalter: `KAYAK_TFT=0` (Rückmeldung aus), `KAYAK_TFT_ONDELEGATE=0`, `KAYAK_TFT_SIZE` (Startwert Size, Standard 100).

**v5z (24.10.2026) – Heimtest gegen OBS (Quelle „Farbe“ 1920×1080) und Korrektur (noch am Panel/OBS zu testen):**
- Befund: v5y rechnete Absolutwerte in riesige Relativschritte um (Size 50 → 49248×27702 px und OBS-Fehler „scaleX is too small or large“, X 10 → 40960 px; Crop blieb bei −2,5/0,27 hängen).
- Neu: das **Modell im Soft-Frame ist die Wahrheit** (Size, X, Y, Twist, Crop in Panel-Einheiten) und wird **absolut** auf die OBS-Transformation abgebildet (`OBS.setKey`):
  - Size: 100 = Quelle füllt die Leinwand (an Bildschirm angepasst), 50 = 960×540, 200 = 3840×2160; Bereich 1…400.
  - X/Y: −100…+100 = ±Leinwandbreite bzw. ±Leinwandhöhe (±1920 / ±1080 px); 0/0 = Mitte; Y hoch = +. `KAYAK_XY_RANGE` ändert die Einheiten für die volle Leinwand.
  - Crop: rechts/links ±16 = ganze Quellbreite, oben/unten ±9 = ganze Quellhöhe (negativ = in OBS 0); das sichtbare Bild bleibt beim Beschneiden an seinem Platz.
  - Twist: Grad (Panel gegen den Uhrzeiger = +), in OBS als Drehung um die Bildmitte.
  - Der OBS-Bezugspunkt (Oben Links, Mitte, …) ist egal; die Lage wird über das Bildzentrum gerechnet. Bounding-Box wird auf „Keine Begrenzung“ gestellt.
  - Opacity absolut (0…4096 = 0…100 %), Clip Low → `luma_min`, Clip Hi → `luma_max` im OBS-Filter „Kayak Luma“ (Luma Key; Panel-Prozent 0…100 = 0…1, Glättung stellt man in OBS selbst ein) – ab v5za; v5z hatte Hi auf die Glättung gelegt. Opacity im Filter „Kayak Opacity“ (Farbkorrektur). Beide Filter sieht man in OBS per Rechtsklick auf die Quelle → Filter; sie werden beim ersten Drehen automatisch angelegt.
- v5zb: Encoder-Empfindlichkeit als Faktor auf die Panel-Schritte (Beschleunigung macht das Panel selbst): `KAYAK_GAIN_SIZE`, `KAYAK_GAIN_XY`, `KAYAK_GAIN_TWIST` (je 1), `KAYAK_GAIN_CROP` (0,25, weil Crop zu grob war). Zifferneingabe unberührt. Opacity/Clip nicht skaliert.
- **v5zc – Versuch M/E-Tally (geraten, kein Mitschnitt; der Frame mit M/Es ist an Studio Berlin verkauft, „XBar Tally“ in den Personal Settings hilft nicht):** `KAYAK_ME_TALLY=1` sendet je M/E drei Tally-Blöcke wie bei P/P (0 = PGM-Maske, 1 leer, 2 = PST-Maske), mit der M/E-Nummer im Byte vor der „02“ (Annahme: Ebenenbyte). `KAYAK_ME_TALLY=2` sendet stattdessen Blöcke 3…11 (3 pro M/E) ohne Ebenenbyte. Standard 0 = aus. **Ergebnis 24.10.: Modus 1 und 2 ohne Wirkung, die M/E-Tasten bleiben weiß (hell). Bewusst so belassen – Aufwand größer als Nutzen. Finale Version: v5zb (v5zc nur mit Versuchsschalter).** Zu beobachten: wird die M/E-PGM-Taste rot, springen Tasten zurück, reagiert das Panel noch? Log: `[M/E] M/E1 Tally-Versuch Modus …`.
- **Save/Load am Soft-Frame bestätigt (24.10., v5zd, Name „21Broadcast“, ohne KAYAK_APPNAME):** Save und Load gehen. Vorher war Save gesperrt, vermutlich weil der Name im Save-Ablauf (alt: „20230203 DUPLEX1-NORM“) nicht zum gemeldeten „21Broadcast“ passte. Noch zu testen: Save → Neustart → übernimmt das Panel die gespeicherte appli_cp.ini (Batterie leer)?
- (Vorgeschichte) Save im AppliControl-Menü gesperrt, Ursache war offen. Befund aus boot_real/boot_soft: Der echte Frame meldet beim Boot den Applikationsnamen `99 23 00 01 [Länge][Name]` (unicast + multicast, Name „20230203 DUPLEX1-NORM“); der Soft-Frame meldet standardmäßig „21Broadcast“ (`KAYAK_APPNAME`, seit v4f). Test: `KAYAK_APPNAME=orig`. v5x Save/Load nutzte fest den alten Namen (v5zd korrigiert). Noch fehlend: Foto der AppliControl-Seite im Soft-Frame-Betrieb + Mitschnitt vom Öffnen der Seite (was das Panel dabei vom Frame verlangt). Beim echten Frame ist die Liste „Available Applications“ vor dem ersten Save nur „default“, danach kommt der Name dazu.
- Beobachtung 24.10.: X/Y 0 ergab −1/−0,5 px, weil Size ≈ 100,11 % statt 100 – kein Mapping-Fehler (erst Size 100 setzen, dann prüfen). Idee: Raste bei Size 100 ±0,2.
- Joystick (kleine Schritte ±2 bzw. `c5`-Format) bleibt relativ wie bisher; das TFT folgt über die Abfrage.
- **Rückmeldung OBS → TFT:** beim Delegieren von Key 1–4 wird die Quelle (n-te von unten in PST) aus OBS gelesen und ans TFT geschickt; solange ein Key delegiert ist, wird alle 1 s verglichen
  (nicht innerhalb 1,5 s nach Panel-Eingabe) und nur bei Abweichung ans TFT gesendet. `KAYAK_TFT_POLL` (ms, Standard 1000, 0 = aus).
- Rundlauftest Modell → OBS → Modell für alle Bezugspunkte und Drehungen bestanden (kein Panel-/OBS-Test mit echter Hardware).

## 10. Arbeits-Hinweise

- Nach jeder Dateiübertragung auf den Laptop Dateigröße prüfen.
- Soft-Frame-Log und Mitschnitt immer zusammen auswerten.
- Immer nur eine Änderung pro Test (heute zweimal zwei Dinge gleichzeitig → Ursache nicht trennbar).
- Arbeitsstand liegt im OneDrive/Windows-Ordner; GitHub nur zur Veröffentlichung
  (keine GV-/Arbeitgeber-Konfigurationsdateien ins öffentliche Repo).

## 12. Tasten-Beschriftung (30.10.2026, v6, nur im Test mit simuliertem OBS)
Idee: kleine Displays über den Tasten (wie bei Kayenne/Karrera: 3 Displays zu je 5 Tasten, nur Namen, kein Tally). `kayak-labels.js` (von v6 geladen) liefert die 15 Namen je Ebene:
- Ebene: P/P = OBS-Szenenliste, M/E n = Liste des Source Switchers (`meSources`). Erkennung der Ebene aus der Panel-Abfrage nach dem Umschalten `05 00 24 [n] 20 13/84` (n: 1 = M/E2, 2 = M/E3, 3 = P/P; **0 = M/E1 ist nur vermutet**, deckt sich mit der Boot-Abfrage) und aus Bus-Tasten (Byte 3 = M/E-Nummer).
- **Shift:** das Panel meldet die Shift-Taste nicht an den Frame (ShiftPST.pcapng: nur Tastencodes). Ausgabe enthält immer beide Ebenen (Tasten 1–15 und 16–30); `shift` nur beim Tastendruck erkannt.
- Ausgabe: Testseite `http://127.0.0.1:8088/` (3 Displays à 5 Tasten, Ebene/Shift per Hand umschaltbar), `/labels.json`, `/events` (SSE), `/api/set?level=M/E2&shift=1`, optional UDP (`KAYAK_LABELS_UDP=host:port`). Umbruch `KAYAK_LABELS_COLS` (8) × `KAYAK_LABELS_LINES` (3), Kurznamen in `kayak-labels.json` (`{"Kamera 1":"Kam 1"}`).
- Hardwareideen: ESP32 + 3 OLED-Streifen (z. B. 3,12", 256×64, SSD1322) oder 15 kleine OLEDs über Multiplexer, oder Raspberry Pi + Streifendisplay mit der Webseite. Zu messen am Panel: Tastenabstand, freie Höhe über den Tastenreihen, Platz hinter der Blende, Betrachtungswinkel.

## 13. Rückmeldung OBS → Panel (12.11.2026, v6a, nur P/P)
Anlass: Show-Automatisierung (CuePilot / LiveEdit schalten OBS per OSC) – das Panel soll trotzdem Tally zeigen. Nur P/P; die M/Es liegen verdeckt auf und werden nicht rückgemeldet (sinnvoll erst bei Panels mit mehreren M/Es gleichzeitig, z. B. Kayenne, Sony XR).
- Schalter `KAYAK_OBS_FEEDBACK`: ab v6c Standard an, `0` = aus (v6a: Standard aus).
- 11.12.2026 am echten Aufbau mit Ontime getestet: Panel folgt PGM/PST. Erster Fehlschlag lag nur an der OBS-Adresse (Standard `192.168.5.100`, OBS lief auf `.60`) → `KAYAK_OBS_URL` setzen.
- v6b/v6c: Fehler im Abgleich werden geloggt statt verschluckt; `KAYAK_OBS_DEBUG=1` zeigt jedes OBS-Ereignis (`[OBS-EV]`).
- OBS-Modul meldet `CurrentProgramSceneChanged`, `CurrentPreviewSceneChanged`, `SceneTransitionEnded/VideoEnded`; Soft-Frame liest dann Programm/Vorschau (`readMix`), wandelt Szenenname → Tastencode (`codeOf`) und sendet Lampen + Tally (wie nach CUT).
- Echo-Schutz: bei laufendem Übergang und `KAYAK_OBS_FEEDBACK_GUARD` (1500 ms) nach jeder Panel-Aktion wird nicht synchronisiert, danach einmal nachgezogen. Szene ohne Taste: Meldung im Log, PGM-Taste aus.
- Offen: Übergangsanimation (Hebel/„PST rot“ während einer externen Blende) – bisher springen PGM/PST beim Wechsel; Verhalten der OBS-Ereignisse bei laufender Blende am echten Aufbau prüfen.
