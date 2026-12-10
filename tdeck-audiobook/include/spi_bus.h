#pragma once

#include <Arduino.h>
#include <SPI.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

// Display, microSD and optional LoRa share one SPI bus.
// Only one CS may be asserted at a time.

bool spiBusInit();
bool spiBusLock(TickType_t ticks = pdMS_TO_TICKS(200));
void spiBusUnlock();
void spiBusDeselectAll();

class SpiBusGuard {
public:
  explicit SpiBusGuard(TickType_t ticks = pdMS_TO_TICKS(200))
      : ok_(spiBusLock(ticks)) {}
  ~SpiBusGuard() {
    if (ok_) spiBusUnlock();
  }
  explicit operator bool() const { return ok_; }

private:
  bool ok_;
};
