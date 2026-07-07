/**
 * Payment watcher — ONLY triggers LED for active pay-page sessions.
 *
 * Each open pay page creates a unique Solana Pay `reference` public key.
 * Wallets that pay via the Solana Pay QR include that key in the tx.
 * Random SOL to the merchant wallet is IGNORED.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import mqtt from 'mqtt';
import {
  listPendingSessions,
  markSessionPaid,
  getSessionByReference,
} from '../../shared/sessions.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const MERCHANT_WALLET = process.env.MERCHANT_WALLET;
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const BASE_SOL = Number(process.env.BASE_SOL || '0.001');
const BASE_SECONDS = Number(process.env.BASE_SECONDS || '5');
const MAX_SECONDS = Number(process.env.MAX_SECONDS || '30');
const MIN_SOL = Number(process.env.MIN_SOL || '0.001');

const MQTT_SERVER = process.env.MQTT_SERVER;
const MQTT_PORT = Number(process.env.MQTT_PORT || '8883');
const MQTT_USER = process.env.MQTT_USER;
const MQTT_PASS = process.env.MQTT_PASS;
const MQTT_TOPIC_DISPENSE = process.env.MQTT_TOPIC_DISPENSE || 'thirst/device1/dispense';

const POLL_MS = 2500;

function requireEnv(name, value) {
  if (!value || value.includes('YourSolana') || value.includes('xxxx.') || value.includes('your_')) {
    console.error(`\n❌ Missing or placeholder: ${name}\n`);
    process.exit(1);
  }
}

requireEnv('MERCHANT_WALLET', MERCHANT_WALLET);
requireEnv('MQTT_SERVER', MQTT_SERVER);
requireEnv('MQTT_USER', MQTT_USER);
requireEnv('MQTT_PASS', MQTT_PASS);

function amountToSeconds(sol) {
  if (sol < MIN_SOL) return 0;
  const seconds = (sol / BASE_SOL) * BASE_SECONDS;
  return Math.min(MAX_SECONDS, Math.max(0, Math.round(seconds)));
}

function connectMqtt() {
  const url = `mqtts://${MQTT_SERVER}:${MQTT_PORT}`;
  console.log(`📡 Connecting MQTT: ${url}`);
  const client = mqtt.connect(url, {
    username: MQTT_USER,
    password: MQTT_PASS,
    clientId: `thirst-watcher-${Math.random().toString(16).slice(2, 8)}`,
  });
  client.on('connect', () => console.log('✅ MQTT connected'));
  client.on('error', (err) => console.error('MQTT error:', err.message));
  client.on('reconnect', () => console.log('MQTT reconnecting…'));
  return client;
}

function publishDispense(mqttClient, seconds, signature, sol, reference) {
  const payload = JSON.stringify({
    seconds,
    sol,
    tx: signature,
    reference,
    at: new Date().toISOString(),
  });
  mqttClient.publish(MQTT_TOPIC_DISPENSE, payload, { qos: 1 }, (err) => {
    if (err) console.error('Failed to publish MQTT:', err.message);
    else console.log(`💡 Dispense published → ${MQTT_TOPIC_DISPENSE}: ${payload}`);
  });
}

/**
 * Solana Pay puts `reference` in the tx account keys, so it shows up
 * via getSignaturesForAddress(reference).
 */
async function findTxForReference(connection, referencePubkey) {
  const sigs = await connection.getSignaturesForAddress(referencePubkey, { limit: 5 });
  const ok = sigs.find((s) => !s.err);
  return ok ? ok.signature : null;
}

async function inspectPayment(connection, signature, merchantStr, referenceStr) {
  const tx = await connection.getParsedTransaction(signature, {
    maxSupportedTransactionVersion: 0,
    commitment: 'confirmed',
  });
  if (!tx?.meta || tx.meta.err) return null;

  const keys = tx.transaction.message.accountKeys.map((k) =>
    typeof k === 'string' ? k : k.pubkey.toBase58()
  );

  if (!keys.includes(referenceStr)) return null;

  const idx = keys.indexOf(merchantStr);
  if (idx < 0) return null;

  const delta = (tx.meta.postBalances[idx] ?? 0) - (tx.meta.preBalances[idx] ?? 0);
  if (delta <= 0) return null;

  const sol = delta / LAMPORTS_PER_SOL;
  if (sol + 1e-12 < MIN_SOL) return null;

  return { sol };
}

async function main() {
  const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
  const mqttClient = connectMqtt();

  console.log('💧 Solana Drink Watcher (session-locked)');
  console.log(`   Wallet:  ${MERCHANT_WALLET}`);
  console.log(`   RPC:     ${SOLANA_RPC_URL}`);
  console.log('   Mode:    ONLY payments with an active pay-page reference');
  console.log('   (Random transfers to this wallet are ignored)');
  console.log(`   Topic:   ${MQTT_TOPIC_DISPENSE}\n`);

  async function pollSessions() {
    const pending = listPendingSessions();
    if (pending.length === 0) return;

    for (const session of pending) {
      try {
        const reference = new PublicKey(session.reference);
        const signature = await findTxForReference(connection, reference);
        if (!signature) continue;

        const paid = await inspectPayment(
          connection,
          signature,
          MERCHANT_WALLET,
          session.reference
        );
        if (!paid) {
          console.log(`⚠️  Tx for reference found but not a valid merchant payment: ${signature}`);
          continue;
        }

        const current = getSessionByReference(session.reference);
        if (!current || current.status !== 'pending') continue;

        const marked = markSessionPaid(session.reference, {
          signature,
          solReceived: paid.sol,
        });
        if (!marked) continue;

        const seconds = amountToSeconds(paid.sol) || session.seconds || BASE_SECONDS;

        console.log('─'.repeat(50));
        console.log('✅ Session payment matched (order QR only)');
        console.log(`   Reference: ${session.reference}`);
        console.log(`   Amount:    +${paid.sol} SOL`);
        console.log(`   Tx:        ${signature}`);
        console.log(`   → LED for ${seconds}s`);

        publishDispense(mqttClient, seconds, signature, paid.sol, session.reference);
      } catch (e) {
        console.error('Session poll error:', e.message || e);
      }
    }
  }

  setInterval(pollSessions, POLL_MS);
  await pollSessions();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
