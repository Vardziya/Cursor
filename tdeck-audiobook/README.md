# T-Deck Audiobook Player

Прошивка для **обычного LilyGO T-Deck** (не Pro / не Max): аудиокниги с microSD, resume через `.bmk`, UI на **LVGL + GT911**.

## Возможности

- MP3 / AAC (и WAV/FLAC, если отдаёт `ESP32-audioI2S`) с SD → I2S **MAX98357A** → встроенный динамик
- Закладки в `/audiobooks/.bookmarks/*.bmk` (JSON), автосохранение **каждые 30 с**, resume при открытии трека
- LVGL UI: список со скроллом, Play/Pause, ±30 с, prev/next, **ползунок seek**, громкость
- Общая SPI-шина TFT + SD + LoRa: все CS в HIGH по умолчанию, мьютекс вокруг доступа к SD

## Структура

```
tdeck-audiobook/
├── platformio.ini          # ESP32-S3, TFT_eSPI, LVGL, ESP32-audioI2S
├── include/
│   ├── board_pins.h        # пины T-Deck
│   ├── spi_bus.h           # мьютекс общей SPI
│   ├── bookmarks.h         # .bmk API
│   ├── audio_player.h
│   ├── touch_gt911.h
│   ├── ui.h
│   └── lv_conf.h
├── src/
│   ├── main.cpp
│   ├── spi_bus.cpp
│   ├── bookmarks.cpp
│   ├── audio_player.cpp
│   ├── touch_gt911.cpp
│   └── ui.cpp
└── data/                   # схема каталогов на SD (не прошивается)
```

## Карта SD (FAT32)

```
/audiobooks/
├── .bookmarks/          # создаётся автоматически
│   └── ....bmk
├── Author/
│   ├── book_part1.mp3
│   └── book_part2.mp3
└── single_book.mp3
```

Формат `.bmk`:

```json
{"file":"/audiobooks/Author/book.mp3","pos_sec":1234,"volume":16,"updated":1710000000}
```

## Сборка (PlatformIO) — рекомендуется

1. Установите [PlatformIO](https://platformio.org/) (VS Code / Cursor / CLI).
2. Подключите T-Deck по USB-C, включите питание (ползунок к USB).
3. В каталоге проекта:

```bash
cd tdeck-audiobook
pio run -t upload
pio device monitor -b 115200
```

Плата в `platformio.ini`: `esp32-s3-devkitc-1`, Flash **16 MB**, OPI PSRAM, CDC on boot.

Если порт не тот:

```bash
pio run -t upload --upload-port /dev/ttyACM0
```

## Сборка (Arduino IDE)

1. Arduino IDE 2.x → Boards Manager → **esp32** by Espressif (2.0.14+ / 3.x).
2. Настройки платы:
   - Board: **ESP32S3 Dev Module**
   - USB CDC On Boot: **Enabled**
   - PSRAM: **OPI PSRAM**
   - Flash Size: **16MB**
   - Partition Scheme: **16M Flash (3MB APP…)** или близкий
3. Библиотеки (Library Manager):
   - `TFT_eSPI` (Bodmer)
   - `lvgl` (8.3.x)
   - `ESP32-audioI2S` (schreibfaul1)
   - `ArduinoJson` (bblanchon)
4. В `TFT_eSPI/User_Setup.h` (или `User_Setup_Select.h`) задайте те же пины, что в `platformio.ini` / `board_pins.h` (ST7789, MOSI 41, SCLK 40, MISO 38, CS 12, DC 11, RST -1).
5. Скопируйте содержимое `include/` и `src/` в скетч (или откройте как project с несколькими `.cpp`).
6. Положите `lv_conf.h` так, чтобы LVGL его видел (`LV_CONF_INCLUDE_SIMPLE`).
7. Upload.

## Пины (кратко)

| Функция | GPIO |
|--------|------|
| POWERON | 10 (HIGH) |
| I2S BCK / WS / DOUT | 7 / 5 / 6 |
| SPI SCK / MISO / MOSI | 40 / 38 / 41 |
| TFT CS / DC / BL | 12 / 11 / 42 |
| SD CS | 39 |
| LoRa CS (держать HIGH) | 9 |
| I2C SDA / SCL | 18 / 8 |
| GT911 INT | 16 |

## Ограничения

- Нет 3.5 мм jack — только встроенный динамик (MAX98357A).
- Meck / Fennek на эту плату не ставятся; это отдельная прошивка.
- Одновременный доступ TFT+SD с разных ядер не используется: `audio.loop()` и `lv_timer_handler()` в одном `loop()`.
- Seek: `setAudioPlayPosition(sec)` (ESP32-audioI2S **3.0.12**); при сбое — reconnect + seek.
- Лимит API seek — `uint16_t` секунд (~18 ч); для более длинных файлов обновите библиотеку.
- AAC/M4A: предпочтителен **44100 Hz** (ограничение I2S/ESP32-S3).
- Прошивка успешно собирается: `pio run` → `firmware.bin`.

## Лицензия

MIT (код в этом каталоге). Библиотеки — по их лицензиям.
