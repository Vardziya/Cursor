#pragma once

#include <Arduino.h>
#include "audio_player.h"

bool uiBegin(AudioPlayer &player);
void uiLoop();
void uiRefreshTrackList();
void uiSyncFromPlayer();
