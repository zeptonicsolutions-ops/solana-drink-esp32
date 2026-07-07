/**
 * Solana Drink — ESP32-C3 firmware (LED test)
 * MQTT dispense → built-in LED ON for N seconds, then OFF.
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "secrets.h"

#ifndef LED_ACTIVE_LOW
#define LED_ACTIVE_LOW 0
#endif

WiFiClientSecure wifiClient;
PubSubClient mqtt(wifiClient);

unsigned long ledOffAt = 0;
bool ledOn = false;

void setLed(bool on) {
#if LED_ACTIVE_LOW
  digitalWrite(LED_PIN, on ? LOW : HIGH);
#else
  digitalWrite(LED_PIN, on ? HIGH : LOW);
#endif
  ledOn = on;
  if (!on) ledOffAt = 0;
}

void handleDispensePayload(const String &msg) {
  int seconds = 0;

  if (msg.length() && (msg[0] == '{' || msg[0] == '[')) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, msg);
    if (!err && doc["seconds"].is<int>()) {
      seconds = doc["seconds"].as<int>();
    } else if (!err && doc["seconds"].is<float>()) {
      seconds = (int)doc["seconds"].as<float>();
    }
  } else {
    seconds = msg.toInt();
  }

  if (seconds <= 0) {
    Serial.println("Ignore dispense with seconds <= 0");
    return;
  }

  if (seconds > 120) seconds = 120;

  Serial.printf("LED ON for %d seconds\n", seconds);
  setLed(true);
  ledOffAt = millis() + (unsigned long)seconds * 1000UL;
}

void callback(char *topic, byte *payload, unsigned int length) {
  String msg;
  msg.reserve(length);
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];

  Serial.printf("MQTT %s -> %s\n", topic, msg.c_str());

  if (String(topic) == MQTT_TOPIC_DISPENSE) {
    handleDispensePayload(msg);
  }
}

void ensureMqtt() {
  while (!mqtt.connected()) {
    Serial.print("MQTT connect... ");
    String clientId = "thirst-esp32c3-";
    clientId += String((uint32_t)ESP.getEfuseMac(), HEX);

    if (mqtt.connect(clientId.c_str(), MQTT_USER, MQTT_PASS,
                     MQTT_TOPIC_STATUS, 1, true, "offline")) {
      Serial.println("ok");
      mqtt.publish(MQTT_TOPIC_STATUS, "online", true);
      mqtt.subscribe(MQTT_TOPIC_DISPENSE);
    } else {
      Serial.printf("fail rc=%d — retry in 2s\n", mqtt.state());
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(1500);  // C3 USB-CDC: give host time to open serial
  pinMode(LED_PIN, OUTPUT);
  setLed(false);

  Serial.println("\nSolana Drink ESP32-C3 (LED test)");
  Serial.printf("LED pin=%d active_low=%d\n", LED_PIN, LED_ACTIVE_LOW);
  Serial.printf("Connecting WiFi: %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
    if (millis() - start > 40000) {
      Serial.println("\nWiFi timeout — check SSID/password (use 2.4 GHz)");
      start = millis();
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
  }
  Serial.printf("\nWiFi OK  IP=%s\n", WiFi.localIP().toString().c_str());

  wifiClient.setInsecure();
  mqtt.setServer(MQTT_SERVER, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setBufferSize(512);

  // Brief blink to show firmware is alive
  setLed(true);
  delay(200);
  setLed(false);
}

void loop() {
  if (!mqtt.connected()) ensureMqtt();
  mqtt.loop();

  if (ledOn && ledOffAt != 0 && (long)(millis() - ledOffAt) >= 0) {
    Serial.println("LED OFF");
    setLed(false);
  }
}
