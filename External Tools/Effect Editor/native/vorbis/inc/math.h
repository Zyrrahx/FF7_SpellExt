#ifndef SHIM_MATH_H
#define SHIM_MATH_H
/* wasm has instructions for these */
#define sqrt(x) __builtin_sqrt(x)
#define fabs(x) __builtin_fabs(x)
#define floor(x) __builtin_floor(x)
#define ceil(x) __builtin_ceil(x)
#define rint(x) __builtin_rint(x)
#define sqrtf(x) __builtin_sqrtf(x)
#define fabsf(x) __builtin_fabsf(x)
#define floorf(x) __builtin_floorf(x)
#define ceilf(x) __builtin_ceilf(x)
#define rintf(x) __builtin_rintf(x)
/* the rest from the host (JS Math, V8's fdlibm port) in this probe */
#define SHIM_IMPORT(n) __attribute__((import_module("env"), import_name(n)))
SHIM_IMPORT("exp") double exp(double); SHIM_IMPORT("log") double log(double); SHIM_IMPORT("pow") double pow(double, double);
SHIM_IMPORT("sin") double sin(double); SHIM_IMPORT("cos") double cos(double); SHIM_IMPORT("atan") double atan(double);
SHIM_IMPORT("acos") double acos(double);
double ldexp(double, int);
#define M_PI 3.14159265358979323846
#endif
