# Solana Drink → ESP32

Pay SOL from a phone wallet → your app confirms the payment → MQTT → an **ESP32** turns the built-in **LED** on for a duration based on the amount paid (stand-in for a drink pump).

```text
Phantom (or similar)  →  Solana Devnet  →  pay page / watcher  →  HiveMQ MQTT  →  ESP32 LED
```

This project is designed for **Devnet testing** first (free test SOL). Do not use mainnet until the full flow works.

---

## What you need

| Item | Purpose |
|------|---------|
| **Node.js 20+** | Pay page (`web/`) and payment watcher (`server/`) |
| **Phantom** (or Solflare) | Customer wallet to pay on **Devnet** |
| **HiveMQ Cloud** (free tier is fine) | MQTT broker between server and ESP32 |
| **ESP32-C3** (or similar) + USB cable | Runs firmware; blinks onboard LED |
| **PlatformIO** (VS Code extension) | Build/flash ESP32 |
| **Wi‑Fi (2.4 GHz preferred)** | ESP32 connectivity |

Optional later: Cloudflare Tunnel / ngrok if you want a public HTTPS URL for the pay page.

---

## Repository layout

| Path | Role |
|------|------|
| `.env.example` | Copy to `.env` — Solana + MQTT + pricing (never commit real secrets) |
| `web/` | Next.js pay page, Solana Pay QR, order sessions, thank-you UI |
| `server/` | Background watcher (backup payment detect + MQTT) |
| `shared/sessions.mjs` | Shared pay-session file helpers |
| `firmware/esp32/` | PlatformIO project — Wi‑Fi + MQTT → LED for N seconds |
| `scripts/start-ngrok.sh` | Optional tunnel helper |
| `SOLANA_WALLET_SETUP.md` | Step-by-step Phantom + Devnet faucet |

---

## 1. Clone and install

```bash
git clone https://github.com/zeptonicsolutions-ops/solana-drink-esp32.git
cd solana-drink-esp32

cp .env.example .env
npm run install:all
```

---

## 2. Configure environment (`.env`)

Edit the project **root** `.env`:

### Solana (merchant = where money is received)

```env
MERCHANT_WALLET=YourPublicWalletAddressHere
SOLANA_RPC_URL=https://api.devnet.solana.com
SOLANA_CLUSTER=devnet
```

- Use only the **public** address (safe to put in `.env`).
- **Never** commit a seed phrase or private key.
- Full wallet + faucet guide: [`SOLANA_WALLET_SETUP.md`](./SOLANA_WALLET_SETUP.md)

### Pricing (LED / pour time)

```env
BASE_SOL=0.001
BASE_SECONDS=5
MAX_SECONDS=30
MIN_SOL=0.001
```

**Formula:**  
`seconds = min(MAX_SECONDS, (paid_sol / BASE_SOL) * BASE_SECONDS)`  

Example: `0.001 SOL` → **5 seconds** LED (default).

### MQTT (must match ESP32 `secrets.h`)

```env
MQTT_SERVER=xxxx.s1.eu.hivemq.cloud
MQTT_PORT=8883
MQTT_USER=your_user
MQTT_PASS=your_password
MQTT_TOPIC_DISPENSE=thirst/device1/dispense
MQTT_TOPIC_STATUS=thirst/device1/status
```

### Optional public URL (phone access)

```env
NEXT_PUBLIC_APP_URL=http://192.168.x.x:3000
# or https://your-tunnel.example.com
```

---

## 3. Create HiveMQ Cloud (MQTT)

1. Sign up: [HiveMQ Cloud](https://www.hivemq.com/mqtt-cloud-broker/)
2. Create a **free cluster**
3. Copy the **hostname** (e.g. `abc123.s1.eu.hivemq.cloud`)
4. Create an MQTT **username + password**
5. Put them in `.env` **and** in ESP32 `secrets.h` (next section)

---

## 4. Flash the ESP32

```bash
cd firmware/esp32
cp include/secrets.h.example include/secrets.h
```

Edit `include/secrets.h`:

```c
#define WIFI_SSID "your_wifi"
#define WIFI_PASSWORD "your_wifi_password"

#define MQTT_SERVER "xxxx.s1.eu.hivemq.cloud"   // same as .env
#define MQTT_PORT 8883
#define MQTT_USER "..."
#define MQTT_PASS "..."

#define MQTT_TOPIC_DISPENSE "thirst/device1/dispense"
#define MQTT_TOPIC_STATUS "thirst/device1/status"

#define LED_PIN 8          // common on ESP32-C3; change if needed
#define LED_ACTIVE_LOW 1   // set 0 if LED polarity is inverted
```

Flash with PlatformIO:

```bash
# from firmware/esp32
~/.platformio/penv/bin/pio run -t upload
~/.platformio/penv/bin/pio device monitor -b 115200
```

You want serial output similar to:

```text
WiFi OK  IP=...
MQTT connect... ok
```

### Manual LED test (no Solana)

From HiveMQ web client (or any MQTT client), publish to `thirst/device1/dispense`:

```json
{"seconds":3}
```

LED should turn on for **3 seconds**, then off.

---

## 5. Run the pay page and watcher

Use **two terminals** from the project root:

```bash
# Terminal 1 — pay page (http://localhost:3000)
npm run dev:web

# Terminal 2 — payment watcher (MQTT backup path)
npm run dev:server
```

Open:

- Local: **http://localhost:3000**
- On phone (same Wi‑Fi): **http://YOUR_LAN_IP:3000** (see `ipconfig getifaddr en0` on macOS)

---

## 6. Fund a customer wallet (Devnet)

You need **two roles** (can be two accounts in one app):

| Role | Use |
|------|-----|
| **Merchant** | Address in `MERCHANT_WALLET` — receives payments |
| **Customer** | Pays with Phantom/Solflare on **Devnet** |

1. Install **Phantom**
2. Create/select the **customer** account
3. Set network to **Devnet** (Settings → Developer / Testnet)
4. Copy customer address → [Solana faucet](https://faucet.solana.com/) → **Devnet** → request SOL  
5. Confirm balance on **Devnet** (Mainnet balance is separate and may show 0)

Details: [`SOLANA_WALLET_SETUP.md`](./SOLANA_WALLET_SETUP.md)

---

## 7. Make a test payment

1. Keep **http://localhost:3000** open (creates an open **order session**)
2. **Do not refresh** until after the pay completes (or use **Pay again** for a new order)
3. In Phantom (**customer**, **Devnet**):
   - Prefer the **Phantom (drink pay)** QR / **Open drink payment in wallet** button when it works
   - Or **Send** to the merchant address for **exactly `BASE_SOL`** (e.g. `0.001`)
4. Within a few seconds you should see:
   - **Thank you for paying! / Enjoy your drink** on the page
   - ESP32 LED on for ~`BASE_SECONDS`

### If the UI updates but the LED is slow or missing

- Confirm ESP32 serial: MQTT online
- Confirm topics match in `.env` and `secrets.h`
- Pay page also publishes MQTT when it detects payment; watcher is a backup (slower if RPC is rate-limited)

### If nothing happens after a successful pay

- Page must stay open with an **active order** (refresh creates a new order; old payment won’t attach)
- Watcher + web must be running
- Public Devnet RPCs can rate-limit; wait and retry, or use a dedicated free RPC key (Helius, etc.) in `SOLANA_RPC_URL`

---

## 8. How order locking works

- Opening the pay page creates a **session** (stored in `data/sessions.json`)
- A payment is matched to the **open order** (not every random transfer forever)
- The same on-chain transaction signature is **not reused** for multiple “thank you” screens
- **Pay again / next customer** starts a fresh order (one click)

---

## 9. Optional: public HTTPS URL (tunnel)

Useful if the phone cannot reach `localhost`:

```bash
# example with ngrok (web must already be on port 3000)
./scripts/start-ngrok.sh
```

Then set in `.env`:

```env
NEXT_PUBLIC_APP_URL=https://YOUR_SUBDOMAIN.ngrok-free.app
```

Restart `npm run dev:web`. Cloudflare Tunnel (`cloudflared tunnel --url http://127.0.0.1:3000`) also works.

---

## 10. Security checklist

- [ ] No seed phrases or private keys in git
- [ ] `.env` and `firmware/esp32/include/secrets.h` are gitignored / not committed
- [ ] Start on **Devnet** only
- [ ] `MAX_SECONDS` caps pour/LED time for safety
- [ ] When moving to a real pump, use a **relay** and hardware safety (fuse, dry-run limits)

---

## 11. Troubleshooting

| Symptom | What to check |
|---------|----------------|
| “Invalid address” on scan | Wallet **Send** scan expects a **plain address**. Use **Address only** mode or type amount after scanning the address QR. Solana Pay links need a Pay-aware scan / “Open in wallet” button. |
| Fee estimation / generate tx failed | Customer on **Devnet**? Enough SOL (~0.01+)? Fresh page/order? Public RPC rate limits? |
| Paid in wallet, no thank-you | Page open? Web + server running? Wait a few seconds. Avoid refreshing mid-pay. |
| Thank-you but no LED | ESP32 Wi‑Fi/MQTT; topic names; serial monitor |
| LED inverted / always on | Flip `LED_ACTIVE_LOW` in `secrets.h`, reflash |
| Customer shows 0 SOL | Wrong network (Mainnet vs Devnet) or needs faucet |

---

## 12. Scripts reference

| Command | Description |
|---------|-------------|
| `npm run install:all` | Install `server/` and `web/` dependencies |
| `npm run dev:web` | Next.js pay page on port 3000 |
| `npm run dev:server` | Payment watcher process |
| `pio run -t upload` | Flash ESP32 (from `firmware/esp32`) |

---

## License / notes

Educational / prototype project. Test thoroughly on Devnet before any real money or real liquid hardware.
