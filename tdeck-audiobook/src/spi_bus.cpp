#include "spi_bus.h"
#include "board_pins.h"

static SemaphoreHandle_t s_spiMutex = nullptr;

bool spiBusInit() {
  pinMode(BOARD_SDCARD_CS, OUTPUT);
  pinMode(BOARD_TFT_CS, OUTPUT);
  pinMode(RADIO_CS_PIN, OUTPUT);
  spiBusDeselectAll();

  if (!s_spiMutex) {
    s_spiMutex = xSemaphoreCreateMutex();
  }
  SPI.begin(BOARD_SPI_SCK, BOARD_SPI_MISO, BOARD_SPI_MOSI);
  return s_spiMutex != nullptr;
}

void spiBusDeselectAll() {
  digitalWrite(BOARD_SDCARD_CS, HIGH);
  digitalWrite(BOARD_TFT_CS, HIGH);
  digitalWrite(RADIO_CS_PIN, HIGH);
}

bool spiBusLock(TickType_t ticks) {
  if (!s_spiMutex) return false;
  return xSemaphoreTake(s_spiMutex, ticks) == pdTRUE;
}

void spiBusUnlock() {
  spiBusDeselectAll();
  if (s_spiMutex) xSemaphoreGive(s_spiMutex);
}
