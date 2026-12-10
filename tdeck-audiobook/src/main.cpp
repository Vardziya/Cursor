#include <Arduino.h>
#include <Wire.h>
#include <SD.h>

#include "board_pins.h"
#include "spi_bus.h"
#include "bookmarks.h"
#include "audio_player.h"
#include "ui.h"

static AudioPlayer player;

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== T-Deck Audiobook Player ===");

  // Peripheral rail must be ON before TFT / SD / I2S / I2C
  pinMode(BOARD_POWERON, OUTPUT);
  digitalWrite(BOARD_POWERON, HIGH);
  delay(100);

  // Keep every SPI CS idle-high before any begin()
  if (!spiBusInit()) {
    Serial.println("[boot] SPI mutex failed");
  }
  spiBusDeselectAll();

  Wire.begin(BOARD_I2C_SDA, BOARD_I2C_SCL);

  {
    SpiBusGuard guard(pdMS_TO_TICKS(1000));
    if (!guard || !SD.begin(BOARD_SDCARD_CS, SPI, 25000000)) {
      Serial.println("[boot] SD mount failed — insert FAT32 card with /audiobooks");
    } else {
      Serial.printf("[boot] SD OK, size=%llu MB\n",
                    (unsigned long long)(SD.cardSize() / (1024 * 1024)));
    }
  }

  bookmarksEnsureDir();
  player.begin();
  player.scanLibrary();

  if (!uiBegin(player)) {
    Serial.println("[boot] UI init failed");
  }

  Serial.println("[boot] ready");
}

void loop() {
  player.loop();
  uiLoop();
  delay(5);
}
