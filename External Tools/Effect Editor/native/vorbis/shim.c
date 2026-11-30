/* shim.c - the few C library pieces libvorbis/libogg's ENCODER needs on wasm32 with no libc (S3 plan probe).
   Memory: one bump heap reset by sxv_reset() before each encode (free is a no-op; an encode of a 30 s clip peaks at a few
   MB). Math: the seven transcendental functions are imported from the host (JS Math); the rest are wasm instructions. */
#include <stddef.h>
#include <math.h>

extern unsigned char __heap_base;
static size_t heap_top, heap_end;
static int heap_failed;
#define ALIGN 16
static int grow_to(size_t need)
{
    while (heap_end < need) {
        if (__builtin_wasm_memory_grow(0, 16) == (size_t)-1) { heap_failed = 1; return 0; }  /* +1 MB */
        heap_end = __builtin_wasm_memory_size(0) * 65536;
    }
    return 1;
}
void sxv_reset(void) { heap_top = ((size_t)&__heap_base + ALIGN - 1) & ~(size_t)(ALIGN - 1); heap_end = __builtin_wasm_memory_size(0) * 65536; heap_failed = 0; }
int sxv_heap_failed(void) { return heap_failed; }
size_t sxv_heap_used(void) { return heap_top - (size_t)&__heap_base; }
void *memset(void *d, int c, size_t n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)c; return d; }
void *memcpy(void *d, const void *s, size_t n) { unsigned char *p = d; const unsigned char *q = s; while (n--) *p++ = *q++; return d; }
void *memmove(void *d, const void *s, size_t n)
{
    unsigned char *p = d; const unsigned char *q = s;
    if (p < q) while (n--) *p++ = *q++; else { p += n; q += n; while (n--) *--p = *--q; }
    return d;
}
int memcmp(const void *a, const void *b, size_t n) { const unsigned char *p = a, *q = b; for (; n; n--, p++, q++) if (*p != *q) return *p - *q; return 0; }
void *memchr(const void *s, int c, size_t n) { const unsigned char *p = s; for (; n; n--, p++) if (*p == (unsigned char)c) return (void *)p; return 0; }
size_t strlen(const char *s) { size_t n = 0; while (s[n]) n++; return n; }
char *strcpy(char *d, const char *s) { char *r = d; while ((*d++ = *s++)) ; return r; }
char *strcat(char *d, const char *s) { strcpy(d + strlen(d), s); return d; }
int abs(int x) { return x < 0 ? -x : x; }
long labs(long x) { return x < 0 ? -x : x; }
void exit(int c) { (void)c; __builtin_trap(); }
double ldexp(double x, int e) { while (e > 0) { x *= 2.0; e--; } while (e < 0) { x *= 0.5; e++; } return x; }
void *malloc(size_t n)
{
    size_t at = (heap_top + ALIGN - 1) & ~(size_t)(ALIGN - 1), start = at + ALIGN;
    if (n > 0x10000000u || !grow_to(start + n)) return 0;
    *(size_t *)at = n;  heap_top = start + n;
    return (void *)start;
}
void *calloc(size_t a, size_t b) { void *p; if (b && a > 0x10000000u / b) return 0; p = malloc(a * b); if (p) memset(p, 0, a * b); return p; }
void free(void *p) { (void)p; }
void *realloc(void *p, size_t n)
{
    void *q; size_t old;
    if (!p) return malloc(n);
    old = *(size_t *)((unsigned char *)p - ALIGN);
    if ((size_t)p + old == heap_top && grow_to((size_t)p + n)) { *(size_t *)((unsigned char *)p - ALIGN) = n; heap_top = (size_t)p + n; return p; }
    q = malloc(n); if (q) memcpy(q, p, old < n ? old : n);
    return q;
}
/* qsort: a stable merge sort (glibc's qsort is a merge sort when memory allows), so equal keys keep their order */
static void msort(unsigned char *b, unsigned char *t, size_t n, size_t s, int (*cmp)(const void *, const void *))
{
    size_t h = n / 2, i = 0, j = h, k = 0;
    if (n < 2) return;
    msort(b, t, h, s, cmp); msort(b + h * s, t, n - h, s, cmp);
    while (i < h && j < n) { if (cmp(b + j * s, b + i * s) < 0) { memcpy(t + k * s, b + j * s, s); j++; } else { memcpy(t + k * s, b + i * s, s); i++; } k++; }
    while (i < h) { memcpy(t + k * s, b + i * s, s); i++; k++; }
    while (j < n) { memcpy(t + k * s, b + j * s, s); j++; k++; }
    memcpy(b, t, n * s);
}
void qsort(void *base, size_t n, size_t s, int (*cmp)(const void *, const void *))
{
    unsigned char *t = malloc(n * s);
    if (t) msort(base, t, n, s, cmp);
}
/* debug-only stdio: never reached by the encoder */
typedef struct shim_FILE FILE;
int fprintf(FILE *f, const char *fmt, ...) { (void)f; (void)fmt; return 0; }
int sprintf(char *s, const char *fmt, ...) { (void)fmt; s[0] = 0; return 0; }
FILE *fopen(const char *p, const char *m) { (void)p; (void)m; return 0; }
int fclose(FILE *f) { (void)f; return 0; }
