#ifndef SHIM_STDLIB_H
#define SHIM_STDLIB_H
#include <stddef.h>
void *malloc(size_t n); void *calloc(size_t a, size_t b); void *realloc(void *p, size_t n); void free(void *p);
void qsort(void *base, size_t n, size_t size, int (*cmp)(const void *, const void *));
int abs(int x); long labs(long x); void exit(int c);
#define alloca(n) __builtin_alloca(n)
#endif
