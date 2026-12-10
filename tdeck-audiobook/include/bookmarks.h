#pragma once

#include <Arduino.h>

// Meck-style bookmarks on SD:
//   /audiobooks/.bookmarks/<safe_name>.bmk
// JSON: {"file":"...","pos_sec":123,"volume":18,"updated":...}

struct Bookmark {
  String filePath;   // absolute path on SD, e.g. /audiobooks/Author/book.mp3
  uint32_t posSec = 0;
  uint8_t volume = 16;
  uint32_t updated = 0;
  bool valid = false;
};

bool bookmarksEnsureDir();
String bookmarkPathFor(const String &audioPath);
bool bookmarkLoad(const String &audioPath, Bookmark &out);
bool bookmarkSave(const Bookmark &bm);
bool bookmarkDelete(const String &audioPath);
