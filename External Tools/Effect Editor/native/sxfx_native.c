/* sxfx_native.c - the native side of the regression (gcc -m32 -O2): the SAME sxfx_core.c, driven by a plan file.
   Each plan line is one call; each call's output buffer is written to stdout as
       == <index> <bytes>\n<the buffer>
   so the JS side (core/plan.js over sxfx.wasm) compares it byte for byte. Files are only read.

   Plan lines (paths are absolute, one space after the command):
     limits | effects PATH | sounds PATH | plain PATH | for K PATH | pages K P | frames MASK CASTER (one record a frame)
     camreset | camera PATH | rsd NAME PATH
   (ABI 2) all | section PATH | ed PATH | framesx MASK CASTER (to frames_end) | walk N | fade D */
#define SXFX_NATIVE 1
#include <stdio.h>
#include <stdlib.h>
#include "sxfx_core.c"

static int load(const char *path)
{
    FILE *f = fopen(path, "rb");
    long n;
    if (!f) return -1;
    fseek(f, 0, SEEK_END); n = ftell(f); fseek(f, 0, SEEK_SET);
    if (n < 0 || n > IN_MAX) { fclose(f); return -2; }
    if (fread(in_text, 1, (size_t)n, f) != (size_t)n) { fclose(f); return -1; }
    fclose(f);
    in_text[n] = 0;
    return (int)n;
}

static int idx;
static void emit(void) { printf("== %d %d\n", idx++, out_n); fwrite(out, 1, (size_t)out_n, stdout); }
static void missing(const char *p) { o_begin(); o_s("{\"missing\":"); o_q(p); o_c('}'); o_end(); emit(); }

int main(int argc, char **argv)
{
    char line[4096];
    FILE *plan;
    if (argc != 2) { fprintf(stderr, "usage: sxfx_native PLAN\n"); return 2; }
    plan = fopen(argv[1], "rb");
    if (!plan) { fprintf(stderr, "no plan %s\n", argv[1]); return 2; }
    while (fgets(line, sizeof line, plan)) {
        char *p = line, *a;
        int n, k, m;
        size_t L = strlen(line);
        while (L && (line[L - 1] == '\n' || line[L - 1] == '\r')) line[--L] = 0;
        if (!L || line[0] == '#') continue;
        a = strchr(p, ' ');
        if (a) *a++ = 0;
        if (!strcmp(p, "limits")) { limits(); emit(); }
        else if (!strcmp(p, "effects")) { if ((n = load(a)) < 0) missing(a); else { effects(n); emit(); } }
        else if (!strcmp(p, "sounds")) { if ((n = load(a)) < 0) missing(a); else { sounds(n); emit(); } }
        else if (!strcmp(p, "plain")) { if ((n = load(a)) < 0) missing(a); else { script_plain(n); emit(); } }
        else if (!strcmp(p, "for")) {
            char *q = strchr(a, ' ');
            *q++ = 0; k = atoi(a);
            if ((n = load(q)) < 0) missing(q); else { script_for(n, k); emit(); }
        } else if (!strcmp(p, "pages")) { sscanf(a, "%d %d", &k, &m); set_pages(k, m); }
        else if (!strcmp(p, "frames")) {
            int f, len;
            sscanf(a, "%d %d", &k, &m);
            len = frames_begin(k, m);
            for (f = 0; f < len; f++) { frame(f); emit(); }
        } else if (!strcmp(p, "camreset")) cam_reset();
        else if (!strcmp(p, "camera")) { if ((n = load(a)) < 0) missing(a); else { camera(n); emit(); } }
        else if (!strcmp(p, "rsd")) {
            char *q = strchr(a, ' ');
            *q++ = 0;
            strncpy(name_text, a, 255);
            if ((n = load(q)) < 0) missing(q); else { rsd_ply(n); emit(); }
        }
        /* (ABI 2) the editor's exports */
        else if (!strcmp(p, "all")) { problems_all(); emit(); }
        else if (!strcmp(p, "section")) { if ((n = load(a)) < 0) missing(a); else { section(n); emit(); } }
        else if (!strcmp(p, "ed")) { if ((n = load(a)) < 0) missing(a); else { script_ed(n); emit(); } }
        else if (!strcmp(p, "framesx")) {
            int f, len;
            sscanf(a, "%d %d", &k, &m);
            frames_begin(k, m);
            len = frames_end();
            for (f = 0; f < len; f++) { frame(f); emit(); }
        } else if (!strcmp(p, "walk")) { loop_walk(atoi(a)); emit(); }
        else if (!strcmp(p, "fade")) { o_begin(); o_i(loop_fade(atoi(a))); o_end(); emit(); }
        else { fprintf(stderr, "unknown plan line: %s\n", p); return 2; }
    }
    fclose(plan);
    return 0;
}
