#pragma once

#include <Arduino.h>
#include <Wire.h>
#include "board_pins.h"

struct TouchPoint {
  int16_t x = 0;
  int16_t y = 0;
  bool pressed = false;
};

class Gt911Touch {
public:
  bool begin(TwoWire &wire = Wire);
  bool read(TouchPoint &out);

private:
  TwoWire *wire_ = nullptr;
  uint8_t addr_ = GT911_ADDR_PRIMARY;

  bool probe(uint8_t addr);
  bool writeReg(uint16_t reg, const uint8_t *data, size_t len);
  bool readReg(uint16_t reg, uint8_t *data, size_t len);
};

