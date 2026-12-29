// The smallest complete plugin: a gain with a switch and a level meter in the page.
#include "webclap.h"
#include <cmath>

namespace
{
    enum { gainId = 1, onId = 2 };

    struct HelloWorld : webclap::Module
    {
        void prepare(double rate, int) override { smooth = (float) (1.0 - std::exp(-1.0 / (0.01 * rate))); interval = (int) (rate / 20.0); reset(); }
        void reset() override { now = target; left = interval; peak = 0; }

        void param(uint32_t id, double v) override
        {
            if (id == gainId) gain = (float) std::pow(10.0, v / 20.0);
            if (id == onId) on = v >= 0.5;
            target = on ? gain : 1.0f;
        }

        void process(const webclap::Block& b) override
        {
            for (int i = 0; i < b.frames; ++i)
            {
                now += smooth * (target - now);
                if (std::abs(target - now) < 1.0e-4f) now = target;   // smaller steps get lost in a float
                for (int c = 0; c < b.channels; ++c)
                {
                    b.data[c][i] *= now;
                    peak = std::fmax(peak, std::abs(b.data[c][i]));
                }
            }
            left -= b.frames;
            if (left <= 0) { left = interval; shown.store(peak); peak = 0; ask = true; }
        }

        bool wantsIdle() override { return ask; }
        void idle(webclap::Ui& ui) override
        {
            if (! ask) return;
            ask = false;
            const float level = shown.load();
            ui.send(&level, sizeof(level));
        }

        float smooth = 1, gain = 1, target = 1, now = 1, peak = 0;
        bool on = true;
        int interval = 2400, left = 2400;
        std::atomic<float> shown { 0 };
        std::atomic<bool> ask { false };
    };
}

const webclap::Info& webclap::info()
{
    static const Info i { "com.example.helloworld", "Hello World", "Example", "0.0.1", "A gain, to start from",
        { { gainId, "Gain", -24.0, 24.0, 0.0, false, "dB" }, { onId, "On", 0, 1, 1, true } },
        { "audio-effect", "stereo" } };
    return i;
}
std::unique_ptr<webclap::Module> webclap::create() { return std::make_unique<HelloWorld>(); }
