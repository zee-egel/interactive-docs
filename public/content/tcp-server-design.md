# Ontwerp: TCP-ingang voor de backend

## Doel

De backend moet telemetry van de C++-runtime kunnen ontvangen via een gewone
TCP-verbinding. De TCP-ingang valideert inkomende events en levert geldige
events aan dezelfde backend-service die de huidige simulator-events verwerkt.
De browser blijft de bestaande WebSocket-API gebruiken.

Dit document beschrijft de eerste versie van die ingang. Het is een ontwerp,
geen serverimplementatie.

## Plaats in de architectuur

De TCP-server is een transportadapter aan de rand van FastAPI. Hij vervangt de
browser-WebSocket niet en hoeft geen aparte applicatie of proces te worden.
FastAPI start en stopt de listener samen met de bestaande service.

```mermaid
flowchart LR
    CPP[C++ runtime] -->|TCP, JSON-regels| TCP[TCP-ingang]
    TCP -->|gevalideerde events| BUS[Backend event-invoer]
    SIM[Simulator] -->|gevalideerde events| BUS
    BUS --> STATE[Laatste event per type]
    BUS --> QUEUE[Begrensde client-queues]
    STATE --> WS[WebSocket naar browser]
    QUEUE --> WS
```

De event-invoer moet een gedeeld intern punt worden. Zowel de bestaande
`TelemetryService`-bron als de TCP-adapter levert daar `TelemetryEvent`-objecten
aan. De TCP-adapter maakt dus niet zelf WebSocket-verbindingen en schrijft
niet rechtstreeks naar browserclients.

## Opstarten en configuratie

FastAPI start de TCP-listener in de applicatie-lifespan en sluit hem bij
shutdown. Een bindfout moet de opstart laten mislukken met een duidelijke fout;
de backend mag niet stil doen alsof TCP actief is.

Voorgestelde instellingen:

| Instelling | Standaard | Betekenis |
| --- | --- | --- |
| `TCP_INGEST_ENABLED` | `true` voor `DATA_SOURCE=robot`, anders `false` | Start de TCP-ingang. |
| `TCP_INGEST_HOST` | `0.0.0.0` | Interface waarop de listener luistert. |
| `TCP_INGEST_PORT` | `9000` | Gedeelde TCP-poort voor de backend-listener en de C++-client. |

De host en poort moeten in Docker expliciet gepubliceerd worden, bijvoorbeeld
`-p 9000:9000`. Op een ontwikkelcomputer kan `127.0.0.1` worden ingesteld om
alleen lokale verbindingen toe te laten. De productieconfiguratie moet de poort
alleen openstellen op het robotnetwerk of achter een passende firewall.

Met `DATA_SOURCE=simulator` blijft de simulator de actieve bron en staat de
TCP-ingang standaard uit. Met `DATA_SOURCE=robot` levert de TCP-ingang de
events voor telemetry. Er is één actieve databron tegelijk; mengen van
simulator- en robot-events zou onduidelijk maken welke bron de status bepaalt.

## Berichtenprotocol versie 1

De client stuurt UTF-8 JSON, één volledig event per regel (JSON Lines). Iedere
regel eindigt op `\n`; `\r\n` wordt ook geaccepteerd. Een regel gebruikt exact
het bestaande event-envelope uit [de API-specificatie](application/api.md#websocket),
bijvoorbeeld:

```json
{"version":1,"type":"robot.pose","timestamp":1789977600000,"sequence":42,"frame":"map","data":{"x":1.25,"y":2.8,"heading":0.42}}
```

De newline is de berichtgrens. TCP zelf bewaart geen berichtgrenzen: één JSON
event kan in meerdere TCP-pakketten aankomen en meerdere events kunnen samen in
één pakket zitten. De server buffert daarom bytes tot een newline en verwerkt
iedere complete regel afzonderlijk. Een gedeeltelijke laatste regel wordt bij
verbreken genegeerd.

De server parseert JSON, valideert het resultaat met
`telemetry_event_adapter` uit `app/protocol.py` en geeft alleen een geldig
`TelemetryEvent` door aan de event-invoer. Eventnamen, veldnamen, eenheden,
timestamp en sequence volgen dus het bestaande contract. Per robot-sessie moet
`sequence` oplopen; herstart begint een nieuwe sessie en moet later expliciet
een sessie-ID krijgen als meerdere robotbronnen nodig zijn.

Versie 1 ondersteunt alleen tekst-events. De huidige C++-client stuurt tekst en
het bestaande TCP-formaat bevat geen afspraak voor binaire camera- of
point-cloudpayloads. Die payloads blijven voorlopig alleen via het bestaande
WebSocket-contract gemodelleerd; voeg voor TCP later een expliciet frameformaat
toe, bijvoorbeeld metadata met een byte-lengte gevolgd door exact dat aantal
bytes.

## Verbindingen en fouten

- De backend accepteert meerdere clients technisch, maar versie 1 staat één
  actieve robot-client tegelijk toe. Een tweede client wordt direct gesloten
  en deze afwijzing wordt als teller/status geregistreerd.
- Bij een ongeldige JSON-regel, een schemafout of een te grote regel wordt die
  verbinding gesloten. Ongeldige input wordt niet naar de browser gestuurd.
- Een onverwachte disconnect wist de laatst ontvangen event-status niet. De
  status geeft wel aan dat de robotverbinding weg is.
- De client mag opnieuw verbinden met een vertraging die geleidelijk oploopt.
  De backend stuurt de laatste status bij een browser-WebSocketverbinding,
  maar speelt geen gemiste robot-events opnieuw af.
- Een client die niet meer leest of berichten te snel stuurt mag geen
  onbeperkte buffer laten groeien. Gebruik begrensde buffers en sluit de
  verbinding wanneer de ingest-queue langdurig vol blijft.
- Geen automatische besturing vanuit deze ingest-socket. Rijcommando's blijven
  op de bestaande `/ws/control`-route en krijgen hun eigen fysieke integratie.

Voor implementatie moeten concrete limieten worden ingesteld: maximale regel-
lengte (voorgesteld 1 MiB), maximale gelijktijdige verbindingen (voorgesteld 1
robotclient), en een idle-timeout (voorgesteld 30 seconden). De limiet van 1 MiB
moet verhoogd worden als een volledige LiDAR-scan als JSON groter blijkt.

## Status en observatie

`GET /api/status` breidt de bestaande bronstatus uit met de TCP-ingang, bijv.:

```json
{
  "source": {"type": "robot", "connected": true},
  "websocketClients": 1,
  "lastMessageAt": 1789977600000,
  "tcpIngest": {"enabled": true, "listening": true, "clientConnected": true}
}
```

`listening` betekent dat de backend de poort succesvol heeft geopend;
`clientConnected` betekent dat een robotclient verbonden is. Houd daarnaast
geaggregeerde tellers bij voor ontvangen events, validatiefouten, gesloten
verbindingen en ingest-queue-overloop. Log geen volledige telemetrypayloads.

## Beveiliging en grenzen

Versie 1 heeft geen authenticatie of versleuteling. Een TCP-poort mag daarom
niet onbeperkt op het publieke internet worden gezet. Beperk netwerktoegang tot
het robotnetwerk, VPN of firewall. Als verkeer over een niet-vertrouwd netwerk
moet lopen, voeg TLS en client-authenticatie toe voordat dit wordt ingezet.

JSON-validatie beperkt de toegestane inhoud maar vervangt geen transportlimiet.
Stel grenzen in op berichtgrootte, aantal clients, buffergrootte en parseertijd.
Behandel alle socketinput als onbetrouwbaar.

## Bestanden en verantwoordelijkheden

- `apps/backend/app/tcp_ingest.py`: asyncio TCP-listener, clientlimieten,
  newline-buffering en verbindingstatus.
- `apps/backend/app/protocol.py`: blijft eigenaar van event-schema's en
  validatie.
- `apps/backend/app/main.py`: start/stopt de listener in de lifespan en voegt
  de TCP-status toe aan `/api/status`.
- `apps/backend/app/sources.py`: behoudt simulator en robotbronkeuze; de
  netwerklistener wordt geen tweede WebSocket- of simulatorimplementatie.
- `docker`-configuratie en `apps/backend/README.md`: documenteren en publiceren
  de TCP-poort en configuratie.

## Acceptatiecriteria voor implementatie

1. Bij `DATA_SOURCE=robot` start de backend de TCP-listener op de ingestelde
   host en poort; bij shutdown sluit hij die listener en actieve clients.
2. Een client kan één geldig JSON-event met newline sturen en ziet dat event
   terugkomen als WebSocket-telemetry.
3. Meerdere events in één TCP-write en één event verdeeld over meerdere writes
   worden correct verwerkt.
4. Ongeldige JSON, ongeldige schema's en regels boven de limiet sluiten de
   betreffende client zonder de backend te laten crashen.
5. De status maakt onderscheid tussen listener actief en robotclient verbonden.
6. Een disconnect wordt zichtbaar en een nieuwe robotclient kan daarna
   verbinden.
7. De simulator blijft werken wanneer de TCP-ingang uit staat.

## Nog te bevestigen vóór implementatie

- Zijn de C++-runtime en backend op hetzelfde vertrouwde LAN/VPN, of is
  authenticatie/TLS vanaf de eerste versie vereist?
- Hoe groot is een echte LiDAR-scan als JSON en past die binnen de voorgestelde
  limiet?
- Moet TCP in versie 1 alleen telemetry ontvangen, of verwacht de C++-kant ook
  antwoorden/acknowledgements?
- Is één robotclient voldoende voor de eerste deployment?
