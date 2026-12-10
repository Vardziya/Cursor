#include "touch_gt911.h"

static constexpr uint16_t REG_STATUS = 0x814E;
static constexpr uint16_t REG_POINT0 = 0x8150;

bool Gt911Touch::probe(uint8_t addr) {
  wire_->beginTransmission(addr);
  return wire_->endTransmission() == 0;
}

bool Gt911Touch::writeReg(uint16_t reg, const uint8_t *data, size_t len) {
  wire_->beginTransmission(addr_);
  wire_->write((uint8_t)(reg >> 8));
  wire_->write((uint8_t)(reg & 0xFF));
  for (size_t i = 0; i < len; ++i) wire_->write(data[i]);
  return wire_->endTransmission() == 0;
}

bool Gt911Touch::readReg(uint16_t reg, uint8_t *data, size_t len) {
  wire_->beginTransmission(addr_);
  wire_->write((uint8_t)(reg >> 8));
  wire_->write((uint8_t)(reg & 0xFF));
  if (wire_->endTransmission(false) != 0) return false;
  size_t got = wire_->requestFrom((int)addr_, (int)len);
  if (got != len) return false;
  for (size_t i = 0; i < len; ++i) data[i] = wire_->read();
  return true;
}

bool Gt911Touch::begin(TwoWire &wire) {
  wire_ = &wire;
  pinMode(BOARD_TOUCH_INT, INPUT);

  if (probe(GT911_ADDR_PRIMARY)) {
    addr_ = GT911_ADDR_PRIMARY;
  } else if (probe(GT911_ADDR_ALT)) {
    addr_ = GT911_ADDR_ALT;
  } else {
    Serial.println("[touch] GT911 not found on 0x5D/0x14");
    return false;
  }
  Serial.printf("[touch] GT911 @ 0x%02X\n", addr_);
  return true;
}

bool Gt911Touch::read(TouchPoint &out) {
  out = TouchPoint{};
  if (!wire_) return false;

  uint8_t status = 0;
  if (!readReg(REG_STATUS, &status, 1)) return false;

  const uint8_t count = status & 0x0F;
  if (!(status & 0x80) || count == 0) {
    // clear buffer flag if set
    if (status & 0x80) {
      uint8_t zero = 0;
      writeReg(REG_STATUS, &zero, 1);
    }
    return true;
  }

  uint8_t buf[8] = {0};
  if (!readReg(REG_POINT0, buf, 8)) return false;

  uint8_t zero = 0;
  writeReg(REG_STATUS, &zero, 1);

  // GT911 raw coords are in native portrait 240x320; UI is landscape 320x240
  const int16_t rawX = (int16_t)(buf[1] | (buf[2] << 8));
  const int16_t rawY = (int16_t)(buf[3] | (buf[4] << 8));

  // Rotate 90° CW to landscape: x' = rawY, y' = TFT_WIDTH - 1 - rawX
  out.x = rawY;
  out.y = 239 - rawX;  // 240-1 - rawX when TFT_WIDTH=240
  if (out.x < 0) out.x = 0;
  if (out.y < 0) out.y = 0;
  if (out.x >= SCREEN_W) out.x = SCREEN_W - 1;
  if (out.y >= SCREEN_H) out.y = SCREEN_H - 1;
  out.pressed = true;
  return true;
}
