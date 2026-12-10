#pragma once

// LilyGO T-Deck (original / Plus) — not Pro / Max
// Source: Xinyuan-LilyGO/T-Deck utilities.h

#define BOARD_POWERON       10

#define BOARD_I2S_WS        5
#define BOARD_I2S_BCK       7
#define BOARD_I2S_DOUT      6

#define BOARD_I2C_SDA       18
#define BOARD_I2C_SCL       8

#define BOARD_BAT_ADC       4
#define BOARD_TOUCH_INT     16
#define BOARD_KEYBOARD_INT  46

#define BOARD_SDCARD_CS     39
#define BOARD_TFT_CS        12
#define RADIO_CS_PIN        9

#define BOARD_TFT_DC        11
#define BOARD_TFT_BACKLIGHT 42

#define BOARD_SPI_MOSI      41
#define BOARD_SPI_MISO      38
#define BOARD_SPI_SCK       40

#define BOARD_TRACK_RIGHT   2
#define BOARD_TRACK_UP      3
#define BOARD_TRACK_LEFT    1
#define BOARD_TRACK_DOWN    15
#define BOARD_BOOT_PIN      0

#define SCREEN_W            320
#define SCREEN_H            240

// GT911 may answer on 0x5D or 0x14 depending on INT strap at reset
#define GT911_ADDR_PRIMARY  0x5D
#define GT911_ADDR_ALT      0x14

#define AUDIOBOOKS_ROOT     "/audiobooks"
#define BOOKMARKS_DIR       "/audiobooks/.bookmarks"
#define BOOKMARK_INTERVAL_MS 30000UL
