#include "ui.h"
#include "board_pins.h"
#include "touch_gt911.h"

#include <TFT_eSPI.h>
#include <lvgl.h>

static TFT_eSPI tft;
static Gt911Touch touch;
static AudioPlayer *s_player = nullptr;

static lv_disp_draw_buf_t draw_buf;
static lv_color_t *buf1 = nullptr;
static lv_color_t *buf2 = nullptr;

static lv_obj_t *list = nullptr;
static lv_obj_t *lblTitle = nullptr;
static lv_obj_t *lblTime = nullptr;
static lv_obj_t *sliderSeek = nullptr;
static lv_obj_t *sliderVol = nullptr;
static lv_obj_t *btnPlay = nullptr;
static bool s_seekDragging = false;
static uint32_t s_lastUiSync = 0;

static void setBacklightLevel(uint8_t level) {
  // T-Deck backlight is pulse-stepped (0..16), not PWM
  pinMode(BOARD_TFT_BACKLIGHT, OUTPUT);
  digitalWrite(BOARD_TFT_BACKLIGHT, LOW);
  delay(2);
  if (level > 16) level = 16;
  for (uint8_t i = 0; i < level; ++i) {
    digitalWrite(BOARD_TFT_BACKLIGHT, HIGH);
    delayMicroseconds(20);
    digitalWrite(BOARD_TFT_BACKLIGHT, LOW);
    delayMicroseconds(20);
  }
  digitalWrite(BOARD_TFT_BACKLIGHT, HIGH);
}

static void lvglFlush(lv_disp_drv_t *disp, const lv_area_t *area, lv_color_t *color_p) {
  uint32_t w = (area->x2 - area->x1 + 1);
  uint32_t h = (area->y2 - area->y1 + 1);
  tft.startWrite();
  tft.setAddrWindow(area->x1, area->y1, w, h);
  tft.pushColors((uint16_t *)&color_p->full, w * h, true);
  tft.endWrite();
  lv_disp_flush_ready(disp);
}

static void lvglTouchRead(lv_indev_drv_t *drv, lv_indev_data_t *data) {
  (void)drv;
  TouchPoint p;
  if (!touch.read(p) || !p.pressed) {
    data->state = LV_INDEV_STATE_RELEASED;
    return;
  }
  data->state = LV_INDEV_STATE_PRESSED;
  data->point.x = p.x;
  data->point.y = p.y;
}

static void onTrackClicked(lv_event_t *e) {
  size_t idx = (size_t)(uintptr_t)lv_event_get_user_data(e);
  if (!s_player) return;
  s_player->openTrack(idx, true);
  uiSyncFromPlayer();
}

static void onPlay(lv_event_t *e) {
  (void)e;
  if (!s_player) return;
  s_player->togglePlayPause();
  uiSyncFromPlayer();
}

static void onPrev(lv_event_t *e) {
  (void)e;
  if (!s_player) return;
  s_player->prev();
  uiSyncFromPlayer();
}

static void onNext(lv_event_t *e) {
  (void)e;
  if (!s_player) return;
  s_player->next();
  uiSyncFromPlayer();
}

static void onRew(lv_event_t *e) {
  (void)e;
  if (!s_player) return;
  s_player->seekRelative(-30);
  uiSyncFromPlayer();
}

static void onFwd(lv_event_t *e) {
  (void)e;
  if (!s_player) return;
  s_player->seekRelative(+30);
  uiSyncFromPlayer();
}

static void onSeekChanged(lv_event_t *e) {
  lv_event_code_t code = lv_event_get_code(e);
  if (code == LV_EVENT_PRESSED || code == LV_EVENT_PRESSING) {
    s_seekDragging = true;
  } else if (code == LV_EVENT_RELEASED || code == LV_EVENT_PRESS_LOST) {
    if (!s_player) return;
    int val = lv_slider_get_value(sliderSeek);
    s_player->seekAbsolute((uint32_t)val);
    s_seekDragging = false;
    uiSyncFromPlayer();
  }
}

static void onVolChanged(lv_event_t *e) {
  if (!s_player) return;
  int val = lv_slider_get_value(lv_event_get_target(e));
  s_player->setVolume((uint8_t)val);
}

static lv_obj_t *makeBtn(lv_obj_t *parent, const char *txt, lv_event_cb_t cb) {
  lv_obj_t *btn = lv_btn_create(parent);
  lv_obj_set_size(btn, 56, 36);
  lv_obj_add_event_cb(btn, cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_t *label = lv_label_create(btn);
  lv_label_set_text(label, txt);
  lv_obj_center(label);
  return btn;
}

bool uiBegin(AudioPlayer &player) {
  s_player = &player;

  tft.init();
  tft.setRotation(1);  // landscape 320x240
  tft.fillScreen(TFT_BLACK);
  setBacklightLevel(12);

  if (!touch.begin(Wire)) {
    Serial.println("[ui] continuing without touch");
  }

  lv_init();

  const size_t px = SCREEN_W * 20;
  buf1 = (lv_color_t *)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_DMA | MALLOC_CAP_INTERNAL);
  buf2 = (lv_color_t *)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_DMA | MALLOC_CAP_INTERNAL);
  if (!buf1) {
    buf1 = (lv_color_t *)malloc(px * sizeof(lv_color_t));
  }
  if (!buf1) return false;
  lv_disp_draw_buf_init(&draw_buf, buf1, buf2, px);

  static lv_disp_drv_t disp_drv;
  lv_disp_drv_init(&disp_drv);
  disp_drv.hor_res = SCREEN_W;
  disp_drv.ver_res = SCREEN_H;
  disp_drv.flush_cb = lvglFlush;
  disp_drv.draw_buf = &draw_buf;
  lv_disp_drv_register(&disp_drv);

  static lv_indev_drv_t indev_drv;
  lv_indev_drv_init(&indev_drv);
  indev_drv.type = LV_INDEV_TYPE_POINTER;
  indev_drv.read_cb = lvglTouchRead;
  lv_indev_drv_register(&indev_drv);

  lv_obj_t *scr = lv_scr_act();
  lv_obj_set_style_bg_color(scr, lv_color_hex(0x121212), 0);

  // Left: track list
  list = lv_list_create(scr);
  lv_obj_set_size(list, 150, 236);
  lv_obj_align(list, LV_ALIGN_LEFT_MID, 2, 0);

  // Right panel
  lv_obj_t *panel = lv_obj_create(scr);
  lv_obj_set_size(panel, 164, 236);
  lv_obj_align(panel, LV_ALIGN_RIGHT_MID, -2, 0);
  lv_obj_set_style_pad_all(panel, 6, 0);
  lv_obj_set_flex_flow(panel, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(panel, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_bg_color(panel, lv_color_hex(0x1E1E1E), 0);
  lv_obj_set_style_border_width(panel, 0, 0);

  lblTitle = lv_label_create(panel);
  lv_label_set_long_mode(lblTitle, LV_LABEL_LONG_WRAP);
  lv_obj_set_width(lblTitle, 148);
  lv_label_set_text(lblTitle, "T-Deck Audiobook");

  lblTime = lv_label_create(panel);
  lv_label_set_text(lblTime, "00:00 / 00:00");

  sliderSeek = lv_slider_create(panel);
  lv_obj_set_width(sliderSeek, 148);
  lv_slider_set_range(sliderSeek, 0, 1);
  lv_obj_add_event_cb(sliderSeek, onSeekChanged, LV_EVENT_ALL, nullptr);

  lv_obj_t *row = lv_obj_create(panel);
  lv_obj_set_size(row, 148, 44);
  lv_obj_set_style_bg_opa(row, LV_OPA_TRANSP, 0);
  lv_obj_set_style_border_width(row, 0, 0);
  lv_obj_set_style_pad_all(row, 0, 0);
  lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);

  makeBtn(row, "<<", onPrev);
  makeBtn(row, "-30", onRew);
  btnPlay = makeBtn(row, "Play", onPlay);
  makeBtn(row, "+30", onFwd);
  makeBtn(row, ">>", onNext);

  lv_obj_t *volLbl = lv_label_create(panel);
  lv_label_set_text(volLbl, "Volume");

  sliderVol = lv_slider_create(panel);
  lv_obj_set_width(sliderVol, 148);
  lv_slider_set_range(sliderVol, 0, 21);
  lv_slider_set_value(sliderVol, 16, LV_ANIM_OFF);
  lv_obj_add_event_cb(sliderVol, onVolChanged, LV_EVENT_VALUE_CHANGED, nullptr);

  uiRefreshTrackList();
  uiSyncFromPlayer();
  return true;
}

void uiRefreshTrackList() {
  if (!list || !s_player) return;
  lv_obj_clean(list);
  const auto &tracks = s_player->tracks();
  for (size_t i = 0; i < tracks.size(); ++i) {
    String label = tracks[i].folder.length()
                       ? tracks[i].folder + "/" + tracks[i].name
                       : tracks[i].name;
    lv_obj_t *btn = lv_list_add_btn(list, nullptr, label.c_str());
    lv_obj_add_event_cb(btn, onTrackClicked, LV_EVENT_CLICKED, (void *)(uintptr_t)i);
  }
  if (tracks.empty()) {
    lv_list_add_btn(list, nullptr, "No files in /audiobooks");
  }
}

static void fmtTime(char *buf, size_t n, uint32_t sec) {
  snprintf(buf, n, "%02u:%02u", (unsigned)(sec / 60), (unsigned)(sec % 60));
}

void uiSyncFromPlayer() {
  if (!s_player || !lblTitle) return;

  lv_label_set_text(lblTitle, s_player->currentTitle().c_str());

  uint32_t pos = s_player->positionSec();
  uint32_t dur = s_player->durationSec();
  if (dur == 0) dur = 1;

  if (!s_seekDragging) {
    lv_slider_set_range(sliderSeek, 0, (int32_t)dur);
    lv_slider_set_value(sliderSeek, (int32_t)pos, LV_ANIM_OFF);
  }

  char a[16], b[16], line[40];
  fmtTime(a, sizeof(a), pos);
  fmtTime(b, sizeof(b), s_player->durationSec());
  snprintf(line, sizeof(line), "%s / %s", a, b);
  lv_label_set_text(lblTime, line);

  if (btnPlay) {
    lv_obj_t *lab = lv_obj_get_child(btnPlay, 0);
    if (lab) {
      lv_label_set_text(lab, s_player->state() == PlayerState::Playing ? "Pause" : "Play");
    }
  }

  if (sliderVol) {
    lv_slider_set_value(sliderVol, s_player->volume(), LV_ANIM_OFF);
  }
}

void uiLoop() {
  lv_timer_handler();
  if (millis() - s_lastUiSync > 500) {
    s_lastUiSync = millis();
    uiSyncFromPlayer();
  }
}
