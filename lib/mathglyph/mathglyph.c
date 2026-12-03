/*
 * mathglyph.c -- the native half of lib/mathglyph.
 *
 * It reads a glyph by *name* from a real OpenType font and returns its
 * outline as close/move/line/cubic commands in pixels, with the baseline at
 * the origin and y pointing down (the direction Painter draws in).  The
 * JavaScript half, and MathLayout, draw that path with Painter; this is how
 * the STIX radical assembly's uni221A.s4/.x/.t parts are used instead of a
 * hand-drawn approximation.
 *
 *   MathGlyphNative.Outline(font, glyphName, size)
 *       -> { Commands, Advance, XMin, YMin, XMax, YMax }
 *
 * `Commands` is a flat array: 1 x y (move), 2 x y (line), 3 x1 y1 x2 y2 x y
 * (cubic), 4 (close).  `size` is the font size in pixels; the metrics and
 * coordinates are in pixels.  The font is found through Fontconfig, so the
 * caller passes a family such as "STIX Two Math".
 *
 * The plugin links only HarfBuzz and Fontconfig, never the runtime; every
 * value crosses through bta_plugin.h's table.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
#include "bta_plugin.h"

#include <fontconfig/fontconfig.h>
#include <hb.h>
#include <hb-ot.h>

#include <math.h>
#include <stdio.h>
#include <string.h>

typedef struct Outline {
    const BtaHost *host;
    BtaValue       commands;
    double         scale;
    double         min_x, min_y, max_x, max_y;
} Outline;

static void push(BtaHost const *h, Outline *o, double value)
{
    h->push(h, o->commands, h->number(h, value));
}

static void point(Outline *o, double x, double y)
{
    if (x < o->min_x) o->min_x = x;
    if (x > o->max_x) o->max_x = x;
    if (y < o->min_y) o->min_y = y;
    if (y > o->max_y) o->max_y = y;
}

static void move_to(hb_draw_funcs_t *dfuncs, void *draw_data,
                    hb_draw_state_t *st, float x, float y, void *user_data)
{
    Outline *o = draw_data;
    (void)dfuncs; (void)st; (void)user_data;
    push(o->host, o, 1);
    push(o->host, o, x * o->scale);
    push(o->host, o, -y * o->scale);
    point(o, x * o->scale, -y * o->scale);
}

static void line_to(hb_draw_funcs_t *dfuncs, void *draw_data,
                    hb_draw_state_t *st, float x, float y, void *user_data)
{
    Outline *o = draw_data;
    (void)dfuncs; (void)st; (void)user_data;
    push(o->host, o, 2);
    push(o->host, o, x * o->scale);
    push(o->host, o, -y * o->scale);
    point(o, x * o->scale, -y * o->scale);
}

static void cubic_to(hb_draw_funcs_t *dfuncs, void *draw_data,
                     hb_draw_state_t *st,
                     float c1x, float c1y, float c2x, float c2y,
                     float x, float y, void *user_data)
{
    Outline *o = draw_data;
    (void)dfuncs; (void)st; (void)user_data;
    push(o->host, o, 3);
    push(o->host, o, c1x * o->scale);
    push(o->host, o, -c1y * o->scale);
    push(o->host, o, c2x * o->scale);
    push(o->host, o, -c2y * o->scale);
    push(o->host, o, x * o->scale);
    push(o->host, o, -y * o->scale);
    point(o, c1x * o->scale, -c1y * o->scale);
    point(o, c2x * o->scale, -c2y * o->scale);
    point(o, x * o->scale, -y * o->scale);
}

static void close_path(hb_draw_funcs_t *dfuncs, void *draw_data,
                       hb_draw_state_t *st, void *user_data)
{
    Outline *o = draw_data;
    (void)dfuncs; (void)st; (void)user_data;
    push(o->host, o, 4);
}

static hb_draw_funcs_t *draw_funcs(void)
{
    static hb_draw_funcs_t *funcs;

    if (!funcs) {
        funcs = hb_draw_funcs_create();
        hb_draw_funcs_set_move_to_func(funcs, move_to, NULL, NULL);
        hb_draw_funcs_set_line_to_func(funcs, line_to, NULL, NULL);
        hb_draw_funcs_set_cubic_to_func(funcs, cubic_to, NULL, NULL);
        hb_draw_funcs_set_close_path_func(funcs, close_path, NULL, NULL);
    }
    return funcs;
}

/* The font family through Fontconfig, then HarfBuzz's face and font.  The
 * scale is the design unit, so the callbacks answer font units and the
 * caller's `scale` converts to pixels. */
static hb_font_t *load_font(const char *family, unsigned *upem,
                            char *error, size_t error_size)
{
    FcPattern *pattern, *match;
    FcChar8   *file = NULL;
    FcResult   result;
    hb_blob_t *blob;
    hb_face_t *face;
    hb_font_t *font;

    FcInit();
    pattern = FcPatternCreate();
    FcPatternAddString(pattern, FC_FAMILY, (const FcChar8 *)family);
    FcConfigSubstitute(NULL, pattern, FcMatchPattern);
    FcDefaultSubstitute(pattern);
    match = FcFontMatch(NULL, pattern, &result);
    if (!match || FcPatternGetString(match, FC_FILE, 0, &file) != FcResultMatch) {
        snprintf(error, error_size, "MathGlyph: no font file for %s", family);
        if (match) FcPatternDestroy(match);
        FcPatternDestroy(pattern);
        return NULL;
    }
    blob = hb_blob_create_from_file((const char *)file);
    face = hb_face_create(blob, 0);
    font = hb_font_create(face);
    hb_ot_font_set_funcs(font);
    *upem = hb_face_get_upem(face);
    hb_font_set_scale(font, *upem, *upem);

    FcPatternDestroy(match);
    FcPatternDestroy(pattern);
    hb_face_destroy(face);
    hb_blob_destroy(blob);
    return font;
}

static BtaValue outline_fn(const BtaHost *h, void *user, int argc,
                           const BtaValue *argv)
{
    char       error[256];
    unsigned   upem = 0;
    double     size;
    hb_font_t *font;
    hb_codepoint_t glyph = 0;
    Outline    outline;
    BtaValue   result;

    (void)user;
    if (argc < 3 || h->kind(h, argv[0]) != BTA_KIND_STRING ||
        h->kind(h, argv[1]) != BTA_KIND_STRING ||
        h->kind(h, argv[2]) != BTA_KIND_NUMBER) {
        h->fail(h, "MathGlyphNative.Outline(font, glyph, size) expects a "
                   "font family, a glyph name and a pixel size");
        return h->undefined(h);
    }
    size = h->value(h, argv[2]);
    if (!(size > 0) || !isfinite(size)) {
        h->fail(h, "MathGlyphNative.Outline: the size must be positive");
        return h->undefined(h);
    }

    font = load_font(h->text(h, argv[0]), &upem, error, sizeof error);
    if (!font) {
        h->fail(h, error);
        return h->undefined(h);
    }
    if (!hb_font_get_glyph_from_name(font, h->text(h, argv[1]), -1, &glyph) ||
        glyph == 0) {
        char message[256];
        snprintf(message, sizeof message, "MathGlyph: the font has no glyph %s",
                 h->text(h, argv[1]));
        h->fail(h, message);
        hb_font_destroy(font);
        return h->undefined(h);
    }

    outline.host = h;
    outline.scale = size / (double)upem;
    outline.commands = h->array(h);
    outline.min_x = outline.min_y = 1e30;
    outline.max_x = outline.max_y = -1e30;
    hb_font_draw_glyph(font, glyph, draw_funcs(), &outline);

    result = h->object(h);
    h->set(h, result, "Commands", outline.commands);
    h->set(h, result, "Advance",
           h->number(h, hb_font_get_glyph_h_advance(font, glyph) * outline.scale));
    h->set(h, result, "XMin", h->number(h, outline.min_x));
    h->set(h, result, "XMax", h->number(h, outline.max_x));
    h->set(h, result, "YMin", h->number(h, outline.min_y));
    h->set(h, result, "YMax", h->number(h, outline.max_y));

    hb_font_destroy(font);
    return result;
}

static int mathglyph_init(const BtaHost *h, BtaValue global)
{
    BtaValue api = h->object(h);

    h->set(h, api, "Outline",
           h->function(h, "Outline", 3, outline_fn, NULL));
    h->set(h, global, "MathGlyphNative", api);
    h->log(h, "mathglyph: native outlines loaded");
    return 0;
}

static void mathglyph_cleanup(void)
{
}

BTA_PLUGIN_EXPORT BtaPlugin BTA_PLUGIN_ENTRY = {
    BTA_PLUGIN_ABI,
    mathglyph_init,
    mathglyph_cleanup,
};
