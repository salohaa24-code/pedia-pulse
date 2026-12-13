/*
  Pedia Pulse — capture device firmware (starter / placeholder)
  Board: Arduino Uno / Nano / ESP32. Talks to the web app over USB serial (Web Serial),
  115200 baud, one JSON object per line. See the "Protocol" panel in the app.

  Wiring (suggested):
    - LED ring (or LED strip via MOSFET) on PWM pin LED_PIN
    - Push button between BUTTON_PIN and GND (internal pull-up)
    - Optional colour/light sensor TCS34725 on I2C (uncomment USE_TCS34725)

  The camera is the phone/webcam (or a Raspberry Pi camera later). The device controls light,
  checks it is stable, and tells the app WHEN to capture each site.
*/

// #define USE_TCS34725
#ifdef USE_TCS34725
#include <Wire.h>
#include <Adafruit_TCS34725.h>
Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_154MS, TCS34725_GAIN_4X);
#endif

const int LED_PIN = 9;
const int BUTTON_PIN = 2;
int ledLevel = 0;
unsigned long lastStatus = 0;
bool lastButton = HIGH;
String line;

void sendStatus() {
  int lux = ledLevel * 3;           // placeholder estimate without a sensor
  int cct = ledLevel > 0 ? 5000 : 0;
#ifdef USE_TCS34725
  uint16_t r, g, b, c;
  tcs.getRawData(&r, &g, &b, &c);
  lux = (int)tcs.calculateLux(r, g, b);
  cct = (int)tcs.calculateColorTemperature_dn40(r, g, b, c);
#endif
  Serial.print(F("{\"type\":\"status\",\"led\":")); Serial.print(ledLevel);
  Serial.print(F(",\"lux\":")); Serial.print(lux);
  Serial.print(F(",\"cct\":")); Serial.print(cct);
  Serial.print(F(",\"ready\":")); Serial.print(ledLevel >= 180 ? F("true") : F("false"));
  Serial.println(F("}"));
}

// Tiny helpers: this protocol is small, so we avoid a JSON library.
bool has(const String& s, const char* key) { return s.indexOf(key) >= 0; }
int intValue(const String& s, const char* key) {
  int i = s.indexOf(key); if (i < 0) return -1;
  i = s.indexOf(':', i); if (i < 0) return -1;
  return s.substring(i + 1).toInt();
}
String siteOf(const String& s) {
  if (has(s, "\"nail\"")) return "nail";
  if (has(s, "\"palm\"")) return "palm";
  if (has(s, "\"eyelid\"")) return "eyelid";
  return "";
}

void handle(const String& s) {
  if (has(s, "\"ping\"")) {
    Serial.println(F("{\"type\":\"hello\",\"fw\":\"pp-0.1\",\"device\":\"pedia-pulse-capture\"}"));
  } else if (has(s, "\"led\"")) {
    ledLevel = constrain(intValue(s, "\"value\""), 0, 255);
    analogWrite(LED_PIN, ledLevel);
    sendStatus();
  } else if (has(s, "\"calibrate\"")) {
    // TODO: read the colour card with the sensor and compute ΔE against reference values.
    delay(800);
    float deltaE = ledLevel >= 180 ? 1.8 : 5.0;
    Serial.print(F("{\"type\":\"calibration\",\"deltaE\":")); Serial.print(deltaE, 1);
    Serial.println(deltaE < 3 ? F(",\"ok\":true}") : F(",\"ok\":false}"));
  } else if (has(s, "\"capture\"")) {
    String site = siteOf(s);
    if (site.length() == 0) { Serial.println(F("{\"type\":\"error\",\"code\":\"BAD_SITE\"}")); return; }
    if (ledLevel < 180) { Serial.println(F("{\"type\":\"error\",\"code\":\"LIGHT_NOT_READY\"}")); return; }
    delay(300); // let light settle
    Serial.print(F("{\"type\":\"capture\",\"site\":\"")); Serial.print(site); Serial.println(F("\"}"));
  } else {
    Serial.println(F("{\"type\":\"error\",\"code\":\"UNKNOWN_CMD\"}"));
  }
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  Serial.begin(115200);
#ifdef USE_TCS34725
  tcs.begin();
#endif
  Serial.println(F("{\"type\":\"hello\",\"fw\":\"pp-0.1\",\"device\":\"pedia-pulse-capture\"}"));
}

void loop() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n') { handle(line); line = ""; }
    else if (line.length() < 200) line += ch;
  }
  bool b = digitalRead(BUTTON_PIN);
  if (lastButton == HIGH && b == LOW) Serial.println(F("{\"type\":\"button\"}"));
  lastButton = b;
  if (millis() - lastStatus > 1000) { lastStatus = millis(); sendStatus(); }
}
