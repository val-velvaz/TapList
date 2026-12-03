// TapList · lector NFC (ESP32 + RC522)
// Versión conectada a la API (docs/contrato-dispositivo.md).
// Regla de oro: el dispositivo NO decide nada. Lee el UID, lo envía y
// muestra la señal que corresponde a lo que responde el servidor.

#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include "secretos.h"

// ---------- pines ----------
#define SS_PIN  5
#define RST_PIN 22

#define LED_R   25
#define LED_G   26
#define LED_B   27
#define BUZZER  4

// LED RGB de cátodo común (false) o de ánodo común (true)
#define LED_ANODO_COMUN false

// ---------- WiFi ----------
const char* WIFI_SSID = SECRETO_WIFI_SSID;
const char* WIFI_PASS = SECRETO_WIFI_PASS;

// ---------- API ----------
// Los valores van en secretos.h (ver secretos.ejemplo.h).
const char* API_URL = SECRETO_URL_SERVIDOR;

// Id numérico del dispositivo (id_dispositivo).
const char* ID_DISPOSITIVO = SECRETO_DISPOSITIVO_ID;

// La clave viene de secretos.h y se guarda en la NVS del ESP32. Nunca se imprime.
const char* CLAVE_INICIAL = SECRETO_DISPOSITIVO_CLAVE;

// ---------- tiempos ----------
const unsigned long TIEMPO_LED  = 1000;  // cuánto se queda la señal
const unsigned long TIMEOUT_API = 3000;  // el contrato recomienda 3 s

// Solo para probar el circuito. En el aula debe quedar en false (RNF-06:
// el UID no se registra en logs).
const bool DEBUG_UID = false;

MFRC522 sensor(SS_PIN, RST_PIN);
Preferences nvs;
String claveApi;

enum Resultado { ASISTENCIA, RETARDO, RECHAZADA, SIN_GUARDAR };

// ---------- LED ----------
void ledColor(bool r, bool g, bool b) {
  if (LED_ANODO_COMUN) { r = !r; g = !g; b = !b; }
  digitalWrite(LED_R, r);
  digitalWrite(LED_G, g);
  digitalWrite(LED_B, b);
}

void ledApagado()  { ledColor(false, false, false); }
void ledVerde()    { ledColor(false, true,  false); }
void ledAmarillo() { ledColor(true,  true,  false); }
void ledRojo()     { ledColor(true,  false, false); }

// ---------- buzzer ----------
void pitido(unsigned int duracion) {
  digitalWrite(BUZZER, HIGH);
  delay(duracion);
  digitalWrite(BUZZER, LOW);
}

void pitidos(byte cantidad, unsigned int duracion, unsigned int pausa) {
  for (byte i = 0; i < cantidad; i++) {
    pitido(duracion);
    if (i < cantidad - 1) delay(pausa);
  }
}

// ---------- UID en formato canónico ----------
// Hexadecimal, MAYÚSCULAS, sin separadores, del byte 0 al último,
// con dos caracteres por byte (conserva el cero a la izquierda).
// Es la ÚNICA función que convierte el UID a texto.
String uidComoTexto() {
  String uid = "";
  for (byte i = 0; i < sensor.uid.size; i++) {
    if (sensor.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(sensor.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

// ---------- WiFi ----------
void conectarWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.print("Conectando a WiFi");
  unsigned long inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 15000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi conectado. IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("Sin WiFi por ahora; se reintenta en segundo plano.");
  }
}

// ---------- petición a la API ----------
// Devuelve qué señal mostrar. Solo mira el código HTTP y "resultado";
// el texto de "error" es para personas y puede cambiar.
Resultado enviarLectura(const String& uid) {
  if (claveApi.length() == 0) {
    Serial.println("Falta la clave del dispositivo en la NVS.");
    return SIN_GUARDAR;
  }
  if (WiFi.status() != WL_CONNECTED) {
    // No bloqueamos 15 s en el aula: el auto-reconnect lo intenta solo.
    Serial.println("Sin WiFi: lectura NO guardada.");
    return SIN_GUARDAR;
  }

  String cuerpo = "{\"uid\":\"" + uid + "\"}";

  HTTPClient http;
  WiFiClient clienteHttp;
  WiFiClientSecure clienteHttps;

  if (String(API_URL).startsWith("https://")) {
    // TODO producción: sustituir por clienteHttps.setCACert(...) del servidor.
    clienteHttps.setInsecure();
    http.begin(clienteHttps, API_URL);
  } else {
    http.begin(clienteHttp, API_URL);
  }

  http.setConnectTimeout(TIMEOUT_API);
  http.setTimeout(TIMEOUT_API);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Dispositivo-Id", ID_DISPOSITIVO);
  http.addHeader("X-Dispositivo-Clave", claveApi);

  int codigo = http.POST(cuerpo);
  String respuesta = (codigo > 0) ? http.getString() : "";
  http.end();

  Serial.print("HTTP ");
  Serial.println(codigo);   // nunca imprimimos UID, clave ni cuerpo

  if (codigo == 200) {
    if (respuesta.indexOf("\"resultado\":\"ASISTENCIA\"") >= 0) return ASISTENCIA;
    if (respuesta.indexOf("\"resultado\":\"RETARDO\"") >= 0)    return RETARDO;
    if (respuesta.indexOf("\"resultado\":\"RECHAZADA\"") >= 0)  return RECHAZADA;
    return SIN_GUARDAR;     // 200 con algo inesperado
  }
  if (codigo == 400) return RECHAZADA;  // UID mal formado
  return SIN_GUARDAR;                   // 401, 403, 429, 5xx, timeout, sin red
}

// ---------- señales ----------
void mostrarSenal(Resultado r) {
  switch (r) {
    case ASISTENCIA:
      ledVerde();
      pitidos(1, 200, 0);          // 1 pitido corto
      break;
    case RETARDO:
      ledAmarillo();
      pitidos(2, 150, 120);        // 2 pitidos cortos
      break;
    case RECHAZADA:
      ledRojo();
      pitidos(1, 700, 0);          // 1 pitido largo
      break;
    case SIN_GUARDAR:
      for (byte i = 0; i < 3; i++) {   // 3 destellos azules, sin sonido
        ledColor(false, false, true);
        delay(150);
        ledApagado();
        delay(150);
      }
      return;
  }
  delay(TIEMPO_LED);
  ledApagado();
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  pinMode(LED_R, OUTPUT);
  pinMode(LED_G, OUTPUT);
  pinMode(LED_B, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  digitalWrite(BUZZER, LOW);
  ledApagado();

  // Clave del dispositivo en la NVS
  nvs.begin("taplist", false);
  if (strlen(CLAVE_INICIAL) > 0) {
    nvs.putString("clave", CLAVE_INICIAL);
    Serial.println("Clave guardada en la NVS. Vacía CLAVE_INICIAL y vuelve a subir el programa.");
  }
  claveApi = nvs.getString("clave", "");

  conectarWiFi();

  Serial.println("Iniciando RC522...");
  SPI.begin();
  sensor.PCD_Init();
  delay(100);
  Serial.println("RC522 iniciado.");

  // Encendido correcto: LED azul y 1 pitido corto
  ledColor(false, false, true);
  pitido(100);
  delay(300);
  ledApagado();

  Serial.println("Escanea una tarjeta...");
}

void loop() {
  if (!sensor.PICC_IsNewCardPresent()) return;

  if (!sensor.PICC_ReadCardSerial()) {
    Serial.println("No se pudo leer la tarjeta, intenta de nuevo.");
    ledRojo();
    pitidos(1, 700, 0);
    delay(TIEMPO_LED);
    ledApagado();
    return;
  }

  String uid = uidComoTexto();
  if (DEBUG_UID) {
    Serial.print("UID: ");
    Serial.println(uid);
  }

  Resultado r = enviarLectura(uid);
  mostrarSenal(r);

  sensor.PICC_HaltA();
  sensor.PCD_StopCrypto1();

  Serial.println("Escanea una tarjeta...");
}