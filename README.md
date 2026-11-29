# ProMieter Mieterportal

Mieterportal zu ProMieter: Mieter melden sich per E-Mail-Link an, schreiben Nachrichten, melden Schäden mit Foto und übermitteln Zählerstände.

- `index.html`: das Portal (statische Seite, Supabase als Backend)
- Daten liegen im Supabase-Projekt `promieter-portal` (Region Frankfurt). Zugriffsregeln (Row Level Security): Jeder Mieter sieht nur seine eigenen Nachrichten und nur solange sein Mietverhältnis aktiv ist.
- Die Freischaltung der Mieter und der Nachrichtenaustausch mit der ProMieter-App laufen über einen stündlichen Abgleich.

Der eingebettete Schlüssel ist der öffentliche „publishable“ Schlüssel. Er ist für den Einsatz im Browser gedacht; der Schutz der Daten erfolgt über die Zugriffsregeln in der Datenbank.
