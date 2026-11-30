#ifndef SHIM_STDIO_H
#define SHIM_STDIO_H
/* the encoder's stdio use is debug-only (analysis.c _analysis_output, envelope.c under #if 0): never called */
typedef struct shim_FILE FILE;
#define stderr ((FILE *)0)
int fprintf(FILE *f, const char *fmt, ...);
int sprintf(char *s, const char *fmt, ...);
FILE *fopen(const char *p, const char *m);
int fclose(FILE *f);
#endif
