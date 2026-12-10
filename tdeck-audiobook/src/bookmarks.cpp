#include "bookmarks.h"
#include "board_pins.h"
#include "spi_bus.h"

#include <ArduinoJson.h>
#include <SD.h>

static String sanitizeName(const String &audioPath) {
  String s = audioPath;
  if (s.startsWith("/")) s.remove(0, 1);
  for (size_t i = 0; i < s.length(); ++i) {
    char c = s[i];
    if (!(isalnum((unsigned char)c) || c == '-' || c == '_' || c == '.')) {
      s.setCharAt(i, '_');
    }
  }
  if (s.length() > 80) s = s.substring(s.length() - 80);
  return s;
}

bool bookmarksEnsureDir() {
  SpiBusGuard guard;
  if (!guard) return false;
  if (SD.exists(BOOKMARKS_DIR)) return true;
  // create nested path
  if (!SD.exists(AUDIOBOOKS_ROOT)) {
    if (!SD.mkdir(AUDIOBOOKS_ROOT)) return false;
  }
  return SD.mkdir(BOOKMARKS_DIR);
}

String bookmarkPathFor(const String &audioPath) {
  return String(BOOKMARKS_DIR) + "/" + sanitizeName(audioPath) + ".bmk";
}

bool bookmarkLoad(const String &audioPath, Bookmark &out) {
  out = Bookmark{};
  if (!bookmarksEnsureDir()) return false;

  const String path = bookmarkPathFor(audioPath);
  SpiBusGuard guard;
  if (!guard) return false;
  if (!SD.exists(path)) return false;

  File f = SD.open(path, FILE_READ);
  if (!f) return false;
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) return false;

  out.filePath = doc["file"] | audioPath;
  out.posSec = doc["pos_sec"] | 0;
  out.volume = doc["volume"] | 16;
  out.updated = doc["updated"] | 0;
  out.valid = true;
  return true;
}

bool bookmarkSave(const Bookmark &bm) {
  if (bm.filePath.isEmpty()) return false;
  if (!bookmarksEnsureDir()) return false;

  const String path = bookmarkPathFor(bm.filePath);
  SpiBusGuard guard;
  if (!guard) return false;

  File f = SD.open(path, FILE_WRITE);
  if (!f) return false;

  JsonDocument doc;
  doc["file"] = bm.filePath;
  doc["pos_sec"] = bm.posSec;
  doc["volume"] = bm.volume;
  doc["updated"] = bm.updated ? bm.updated : (uint32_t)(millis() / 1000);
  serializeJson(doc, f);
  f.close();
  return true;
}

bool bookmarkDelete(const String &audioPath) {
  SpiBusGuard guard;
  if (!guard) return false;
  const String path = bookmarkPathFor(audioPath);
  if (!SD.exists(path)) return true;
  return SD.remove(path);
}
