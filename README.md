# Solana Drink → ESP32 (LED test)

Pay SOL with a wallet QR → server detects payment → MQTT → ESP32 turns the **built-in LED** on for a time based on amount.

```
Phantom/Solflare  →  Solana (devnet)  →  watcher server  →  HiveMQ  →  ESP32 LED
```

## Project layout

| Path | What it is |
|------|------------|
| `.env.example` | Copy to `.env` and fill secrets |
| `web/` | Pay page + Solana Pay QR (Next.js) |
| `server/` | Watches your wallet; publishes MQTT on payment |
| `firmware/esp32/` | ESP32 firmware (PlatformIO) |
| `SOLANA_WALLET_SETUP.md` | **Create wallet + get Devnet SOL** (step-by-step) |

## Quick start

### 1. Open env file in VS Code

```bash
cp .env.example .env
```

Fill at least:

- `MERCHANT_WALLET` — see **SOLANA_WALLET_SETUP.md**
- `MQTT_*` — HiveMQ Cloud free cluster (see below)

### 2. Install Node dependencies

```bash
npm run install:all
```

### 3. MQTT (HiveMQ Cloud)

1. Sign up: https://www.hivemq.com/mqtt-cloud-broker/
2. Create a free cluster → copy host (e.g. `xxxx.s1.eu.hivemq.cloud`)
3. Access management → create MQTT user + password
4. Put them in `.env` and in `firmware/esp32/include/secrets.h`

### 4. ESP32 firmware

```bash
cd firmware/esp32
cp include/secrets.h.example include/secrets.h
# edit secrets.h: WiFi + same MQTT as .env
```

In VS Code: install **PlatformIO** extension → open `firmware/esp32` → Upload + Monitor.

### 5. Run (two terminals)

```bash
# Terminal 1 — pay page
npm run dev:web

# Terminal 2 — payment watcher
npm run dev:server
```

Open http://localhost:3000 → set Phantom to **Devnet** → scan QR → approve → LED should run.

### 6. Pricing (defaults in `.env`)

| Setting | Default |
|---------|---------|
| `BASE_SOL` | `0.001` |
| `BASE_SECONDS` | `5` |
| `MAX_SECONDS` | `30` |

Formula: `seconds = min(MAX, (sol / BASE_SOL) * BASE_SECONDS)`

## What you fill in (summary)

| Variable | Where |
|----------|--------|
| Merchant wallet public key | `.env` |
| Solana RPC / cluster | `.env` (devnet by default) |
| MQTT host/user/pass | `.env` + `secrets.h` |
| WiFi SSID/password | `secrets.h` only |
| LED pin | `secrets.h` (`LED_PIN`, often `2`) |

Never put a private key or seed phrase in this repo.

## Manual MQTT test (no Solana)

If LED works with MQTT, the chain is good except payments.

With HiveMQ web client or `mosquitto_pub`, publish to `thirst/device1/dispense`:

```json
{"seconds":3}
```

LED should stay on 3 seconds.

## Next (after LED works)

- Replace `LED_PIN` drive with a **relay** pin for a pump
- Same MQTT payload; no Solana changes required
