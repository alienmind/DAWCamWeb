// The few things of JUCE that ported sound code uses, so it compiles without JUCE and without a change.
// Written for this project from the documented behaviour; nothing is copied. Add only what a port needs.
#pragma once

#include <cmath>
#include <cstdint>

namespace juce
{
    using int64 = std::int64_t;

    template <typename T> constexpr T jmin(T a, T b) { return b < a ? b : a; }
    template <typename T> constexpr T jmax(T a, T b) { return a < b ? b : a; }
    template <typename T> constexpr T jlimit(T low, T high, T x) { return x < low ? low : (high < x ? high : x); }

    /** To the nearest, halves to even, as JUCE does. */
    inline int roundToInt(double x) { return (int) std::nearbyint(x); }

    template <typename T> struct MathConstants { static constexpr T pi = (T) 3.141592653589793238L; };
}
