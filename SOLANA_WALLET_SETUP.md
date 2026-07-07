# Step-by-step: Solana wallet + put money on it (Devnet for testing)

Use **Devnet** first. Devnet SOL is free test money — not real dollars.

---

## Part A — Create a wallet (phone, easiest)

### 1. Install Phantom (recommended)

1. On your phone, open the App Store (iOS) or Play Store (Android).
2. Search for **Phantom**.
3. Install the official app (publisher: Phantom Technologies).

Browser alternative: install the [Phantom Chrome extension](https://phantom.app/download).

### 2. Create a new wallet

1. Open Phantom → **Create a new wallet**.
2. Set a strong unlock password / biometrics.
3. You will see a **Secret Recovery Phrase** (12 or 24 words).
4. **Write it on paper** and store it safely.
5. **Never** type it into a website, Discord, chat, or this project.
6. Confirm the words when Phantom asks.

### 3. Copy your public address (safe to share)

1. In Phantom, tap your account name / **Receive**.
2. Copy the address (long base58 string, starts with letters/numbers).
3. Paste it into the project root **`.env`** as:

```env
MERCHANT_WALLET=PasteYourAddressHere
```

This is the address customers pay **to**. It is public — safe in `.env` and in chat if needed.

---

## Part B — Switch Phantom to Devnet (important)

Real Mainnet SOL costs money. For this project start on **Devnet**.

### Phone app

1. Open Phantom → profile / settings (avatar or ☰).
2. Open **Developer Settings** (enable Developer Mode if asked).
3. Set **Network** / **App Network** to **Devnet** (or Solana Devnet).

### Browser extension

1. Click Phantom icon → ⚙️ Settings.
2. **Developer Settings** → enable **Testnet Mode** / select **Devnet**.

If the network toggle is hard to find, update Phantom to the latest version.

Your wallet address is the same; balances on Devnet and Mainnet are **separate**.

---

## Part C — Put “money” on Devnet (free faucet)

1. Open: **https://faucet.solana.com/**
2. Paste your **public** wallet address.
3. Select **Devnet**.
4. Request SOL (often 1–5 SOL per request; rate limits apply).
5. Wait a few seconds.
6. In Phantom (still on Devnet), pull to refresh — you should see a balance.

If the official faucet is busy, try:

- https://solfaucet.com/
- Or search “Solana devnet faucet”

You only need a small amount for testing (e.g. **0.01 SOL** is plenty for many 0.001 payments).

---

## Part D — Two wallets (recommended setup)

| Wallet | Role |
|--------|------|
| **Merchant** (your receive address) | Goes in `MERCHANT_WALLET`. Gets paid. |
| **Customer** (same phone wallet is fine for first test) | Pays from this balance on Devnet. |

For a first test you can use **one** wallet: fund it on Devnet, then pay **to the same address** (self-transfer). The watcher still sees an incoming credit and can trigger the LED.

Later: use a second wallet or a friend’s wallet as the “customer.”

---

## Part E — Paying for real (Mainnet) — only when ready

**Do not do this until Devnet + LED works end-to-end.**

1. Buy SOL on an exchange (Coinbase, Binance, Kraken, etc.) or in Phantom’s buy flow.
2. Withdraw / send SOL to your Phantom address on **Mainnet**.
3. Change project `.env`:

```env
SOLANA_CLUSTER=mainnet-beta
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
```

4. Switch Phantom network back to **Mainnet**.
5. Use tiny amounts for the first real payment.

Mainnet fees are small but real. Double-check the address before sending.

---

## Part F — Checklist for this project

- [ ] Phantom installed and recovery phrase written down offline
- [ ] Public address copied into `.env` as `MERCHANT_WALLET=...`
- [ ] Phantom network set to **Devnet**
- [ ] Faucet funded the address; balance visible in Phantom
- [ ] Ready for MQTT + ESP32 steps in the main README

---

## Security (read once)

| Do | Don’t |
|----|--------|
| Share public address | Share seed phrase / private key |
| Use Devnet for experiments | Commit `.env` or `secrets.h` to GitHub |
| Keep recovery phrase offline | Paste seed into random “wallet connect” sites |

If anyone asks for your seed phrase, it is a scam.
