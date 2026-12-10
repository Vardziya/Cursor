#pragma once

#include <Arduino.h>
#include <vector>
#include "bookmarks.h"

enum class PlayerState : uint8_t {
  Stopped = 0,
  Playing,
  Paused,
};

struct TrackInfo {
  String path;
  String name;
  String folder;
};

class AudioPlayer {
public:
  bool begin();
  void loop();  // call frequently from main / audio task

  bool scanLibrary();
  const std::vector<TrackInfo> &tracks() const { return tracks_; }

  bool openTrack(size_t index, bool resume = true);
  bool openPath(const String &path, bool resume = true);

  void play();
  void pause();
  void togglePlayPause();
  void stop();
  void next();
  void prev();

  void seekRelative(int32_t deltaSec);
  void seekAbsolute(uint32_t sec);
  void setVolume(uint8_t vol0to21);  // ESP32-audioI2S scale 0..21
  uint8_t volume() const { return volume_; }

  PlayerState state() const { return state_; }
  size_t currentIndex() const { return index_; }
  uint32_t positionSec() const;
  uint32_t durationSec() const;
  String currentPath() const;
  String currentTitle() const;

  void forceSaveBookmark();

private:
  void ensureBookmarkTimer();
  void maybeAutosave();
  bool connectFile(const String &path, uint32_t startSec);

  std::vector<TrackInfo> tracks_;
  size_t index_ = 0;
  PlayerState state_ = PlayerState::Stopped;
  uint8_t volume_ = 16;
  uint32_t lastSaveMs_ = 0;
  bool libraryOk_ = false;
};
