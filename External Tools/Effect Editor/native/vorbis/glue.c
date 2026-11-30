/* glue.c - one encode at a time: sxv_begin(channels, rate, quality x 1000, serial), then sxv_input(frames) after
   writing planar floats at sxv_pcm(), sxv_finish(); the Ogg bytes at sxv_out() (sxv_out_len). VBR quality mode,
   the same call vorbis-tools' oggenc makes (vorbis_encode_init_vbr). */
#include <stdlib.h>
#include <string.h>
#include <vorbis/vorbisenc.h>
void sxv_reset(void);
static vorbis_info vi; static vorbis_comment vc; static vorbis_dsp_state vd; static vorbis_block vb;
static ogg_stream_state os; static ogg_page og; static ogg_packet op;
static unsigned char *out; static size_t out_len, out_cap; static int chans; static float pcm_in[2][4096];
static int put(const unsigned char *p, long n)
{
    if (out_len + n > out_cap) { size_t c = out_cap ? out_cap * 2 : 65536; unsigned char *q; while (c < out_len + n) c *= 2; q = realloc(out, c); if (!q) return 0; out = q; out_cap = c; }
    memcpy(out + out_len, p, n); out_len += n; return 1;
}
static int flush(int all)
{
    while (all ? ogg_stream_flush(&os, &og) : ogg_stream_pageout(&os, &og))
        if (!put(og.header, og.header_len) || !put(og.body, og.body_len)) return 0;
    return 1;
}
int sxv_begin(int channels, int rate, int q1000, int serial)
{
    ogg_packet h, hc, hb;
    sxv_reset(); out = 0; out_len = out_cap = 0; chans = channels;
    if (channels < 1 || channels > 2) return -100;
    vorbis_info_init(&vi);
    { int r = vorbis_encode_init_vbr(&vi, channels, rate, q1000 / 1000.0f); if (r) return r; }
    vorbis_comment_init(&vc); vorbis_comment_add_tag(&vc, "ENCODER", "SpellExt Effect Editor (libvorbis 1.3.7, wasm)");
    if (vorbis_analysis_init(&vd, &vi) || vorbis_block_init(&vd, &vb)) return -101;
    ogg_stream_init(&os, serial);
    vorbis_analysis_headerout(&vd, &vc, &h, &hc, &hb);
    ogg_stream_packetin(&os, &h); ogg_stream_packetin(&os, &hc); ogg_stream_packetin(&os, &hb);
    return flush(1) ? 0 : -102;
}
float *sxv_pcm(int ch) { return pcm_in[ch & 1]; }
static int drain(void)
{
    while (vorbis_analysis_blockout(&vd, &vb) == 1) {
        vorbis_analysis(&vb, 0); vorbis_bitrate_addblock(&vb);
        while (vorbis_bitrate_flushpacket(&vd, &op)) { ogg_stream_packetin(&os, &op); if (!flush(0)) return 0; }
    }
    return 1;
}
int sxv_input(int frames)
{
    int c, i; float **b;
    if (frames < 0 || frames > 4096) return -1;
    b = vorbis_analysis_buffer(&vd, frames);
    for (c = 0; c < chans; c++) for (i = 0; i < frames; i++) b[c][i] = pcm_in[c][i];
    vorbis_analysis_wrote(&vd, frames);
    return drain() ? 0 : -2;
}
int sxv_finish(void) { vorbis_analysis_wrote(&vd, 0); return drain() && flush(1) ? 0 : -2; }
unsigned char *sxv_out(void) { return out; }
int sxv_out_len(void) { return (int)out_len; }
