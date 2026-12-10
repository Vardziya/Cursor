#include "audio_player.h"
#include "board_pins.h"
#include "spi_bus.h"

#include <Audio.h>
#include <SD.h>
#include <algorithm>

// Global instance used by ESP32-audioI2S callbacks if needed
static Audio s_audio;
static AudioPlayer *s_self = nullptr;

static bool isAudioExt(const String &name) {
  String n = name;
  n.toLowerCase();
  return n.endsWith(".mp3") || n.endsWith(".aac") || n.endsWith(".m4a") ||
         n.endsWith(".wav") || n.endsWith(".flac");
}

static void scanDir(fs::FS &fs, const char *dirname, const String &folderLabel,
                    std::vector<TrackInfo> &out) {
  File root = fs.open(dirname);
  if (!root || !root.isDirectory()) return;

  File file = root.openNextFile();
  while (file) {
    String path = file.path();
    String name = file.name();
    if (file.isDirectory()) {
      if (name != ".bookmarks" && !name.startsWith(".")) {
        String label = folderLabel.length() ? folderLabel + "/" + name : name;
        scanDir(fs, path.c_str(), label, out);
      }
    } else if (isAudioExt(name)) {
      TrackInfo t;
      t.path = path;
      t.name = name;
      t.folder = folderLabel;
      out.push_back(t);
    }
    file = root.openNextFile();
  }
}

bool AudioPlayer::begin() {
  s_self = this;
  s_audio.setPinout(BOARD_I2S_BCK, BOARD_I2S_WS, BOARD_I2S_DOUT);
  s_audio.setVolume(volume_);
  s_audio.setConnectionTimeout(500, 2700);
  return true;
}

bool AudioPlayer::scanLibrary() {
  tracks_.clear();
  libraryOk_ = false;

  {
    SpiBusGuard guard;
    if (!guard) return false;
    if (!SD.exists(AUDIOBOOKS_ROOT)) {
      SD.mkdir(AUDIOBOOKS_ROOT);
    }
    scanDir(SD, AUDIOBOOKS_ROOT, "", tracks_);
  }

  std::sort(tracks_.begin(), tracks_.end(),
            [](const TrackInfo &a, const TrackInfo &b) {
              if (a.folder == b.folder) return a.name < b.name;
              return a.folder < b.folder;
            });

  libraryOk_ = !tracks_.empty();
  Serial.printf("[audio] tracks found: %u\n", (unsigned)tracks_.size());
  return libraryOk_;
}

bool AudioPlayer::connectFile(const String &path, uint32_t startSec) {
  // ESP32-audioI2S opens SD itself; keep other CS high before connect.
  // connecttoFS 3rd arg is a *byte* offset — for time resume use setAudioPlayPosition.
  spiBusDeselectAll();

  bool ok = s_audio.connecttoFS(SD, path.c_str());
  if (!ok) {
    Serial.printf("[audio] connect failed: %s\n", path.c_str());
    state_ = PlayerState::Stopped;
    return false;
  }
  s_audio.setVolume(volume_);
  if (startSec > 0) {
    // uint16_t API — clamp; very long books may need a later library
    uint16_t sec = (startSec > 65535) ? 65535 : (uint16_t)startSec;
    s_audio.setAudioPlayPosition(sec);
  }
  state_ = PlayerState::Playing;
  lastSaveMs_ = millis();
  return true;
}

bool AudioPlayer::openPath(const String &path, bool resume) {
  forceSaveBookmark();

  uint32_t startSec = 0;
  Bookmark bm;
  if (resume && bookmarkLoad(path, bm) && bm.valid) {
    startSec = bm.posSec;
    if (bm.volume > 0 && bm.volume <= 21) {
      volume_ = bm.volume;
      s_audio.setVolume(volume_);
    }
    Serial.printf("[audio] resume %s @ %u s\n", path.c_str(), startSec);
  }

  // find index if present
  for (size_t i = 0; i < tracks_.size(); ++i) {
    if (tracks_[i].path == path) {
      index_ = i;
      break;
    }
  }
  return connectFile(path, startSec);
}

bool AudioPlayer::openTrack(size_t index, bool resume) {
  if (index >= tracks_.size()) return false;
  index_ = index;
  return openPath(tracks_[index].path, resume);
}

void AudioPlayer::play() {
  if (state_ == PlayerState::Paused) {
    s_audio.pauseResume();
    state_ = PlayerState::Playing;
  } else if (state_ == PlayerState::Stopped && !tracks_.empty()) {
    openTrack(index_, true);
  }
}

void AudioPlayer::pause() {
  if (state_ == PlayerState::Playing) {
    s_audio.pauseResume();
    state_ = PlayerState::Paused;
    forceSaveBookmark();
  }
}

void AudioPlayer::togglePlayPause() {
  if (state_ == PlayerState::Playing) pause();
  else play();
}

void AudioPlayer::stop() {
  forceSaveBookmark();
  s_audio.stopSong();
  state_ = PlayerState::Stopped;
}

void AudioPlayer::next() {
  if (tracks_.empty()) return;
  index_ = (index_ + 1) % tracks_.size();
  openTrack(index_, true);
}

void AudioPlayer::prev() {
  if (tracks_.empty()) return;
  index_ = (index_ == 0) ? tracks_.size() - 1 : index_ - 1;
  openTrack(index_, true);
}

void AudioPlayer::seekRelative(int32_t deltaSec) {
  uint32_t cur = positionSec();
  int32_t next = (int32_t)cur + deltaSec;
  if (next < 0) next = 0;
  uint32_t dur = durationSec();
  if (dur > 0 && (uint32_t)next > dur) next = (int32_t)dur;
  seekAbsolute((uint32_t)next);
}

void AudioPlayer::seekAbsolute(uint32_t sec) {
  if (state_ == PlayerState::Stopped) return;
  uint16_t s = (sec > 65535) ? 65535 : (uint16_t)sec;
  if (!s_audio.setAudioPlayPosition(s)) {
    String path = currentPath();
    if (path.length()) connectFile(path, sec);
  }
  forceSaveBookmark();
}

void AudioPlayer::setVolume(uint8_t vol0to21) {
  if (vol0to21 > 21) vol0to21 = 21;
  volume_ = vol0to21;
  s_audio.setVolume(volume_);
}

uint32_t AudioPlayer::positionSec() const {
  return s_audio.getAudioCurrentTime();
}

uint32_t AudioPlayer::durationSec() const {
  return s_audio.getAudioFileDuration();
}

String AudioPlayer::currentPath() const {
  if (index_ < tracks_.size()) return tracks_[index_].path;
  return String();
}

String AudioPlayer::currentTitle() const {
  if (index_ < tracks_.size()) {
    if (tracks_[index_].folder.length()) {
      return tracks_[index_].folder + " / " + tracks_[index_].name;
    }
    return tracks_[index_].name;
  }
  return String("-");
}

void AudioPlayer::forceSaveBookmark() {
  String path = currentPath();
  if (path.isEmpty()) return;
  if (state_ == PlayerState::Stopped && positionSec() == 0) return;

  Bookmark bm;
  bm.filePath = path;
  bm.posSec = positionSec();
  bm.volume = volume_;
  bm.updated = millis() / 1000;
  bm.valid = true;
  if (bookmarkSave(bm)) {
    lastSaveMs_ = millis();
    Serial.printf("[audio] bookmark %s @ %u s\n", path.c_str(), bm.posSec);
  }
}

void AudioPlayer::maybeAutosave() {
  if (state_ != PlayerState::Playing) return;
  if (millis() - lastSaveMs_ >= BOOKMARK_INTERVAL_MS) {
    forceSaveBookmark();
  }
}

void AudioPlayer::loop() {
  s_audio.loop();
  maybeAutosave();

  if (state_ == PlayerState::Playing && !s_audio.isRunning()) {
    // Track finished — clear bookmark near end and advance
    Bookmark bm;
    bm.filePath = currentPath();
    bm.posSec = 0;
    bm.volume = volume_;
    bm.updated = millis() / 1000;
    bm.valid = true;
    bookmarkSave(bm);
    state_ = PlayerState::Stopped;
    next();
  }
}
