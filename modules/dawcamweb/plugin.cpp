// DAWCamWeb: the sound passes through unchanged, and goes to the page while a take runs. The page films.
// An AutoRec take goes on for 3 s after the transport stops, so the end of the sound is in it, and
// takes under 1 s are dropped. Time is counted in samples. The parameters of the picture are only kept here: the page reads them.
//
// To the page, little endian: u32 kind, u32 take, f64 position in samples of the last frame given, f64 value, then for kind 2
//   1 start   value: 0
//   2 sound   value: position of the first frame; then f32 left, right, left, right...
//   3 end     value: 1 keeps the take, 0 drops it
//   4 clock   value: 0. Four times a second while no take runs, so the page knows the time before the first one
#include "webclap.h"

namespace
{
    enum { recId = 1, autoId, followId, oneFileId, cornerId, sizeId, earlierId };
    enum Kind : uint32_t { start = 1, sound, end, tick };

    struct Entry { uint32_t kind, take, frames; double position; };
    struct Head { uint32_t kind, take; double now, value; };
    static_assert(sizeof(Head) == 24);

    struct DawCamWeb : webclap::Module
    {
        static constexpr double holdSeconds = 3.0, shortestSeconds = 1.0;
        static constexpr uint32_t batch = 1024;   // frames in a message, about 20 ms

        void prepare(double sampleRate, int) override
        {
            rate = sampleRate;
            entries.allocate(1u << 14);
            samples.allocate(1u << 19);           // over 2 s in stereo at 96 kHz
            message.reserve(sizeof(Head) + (batch + 8192) * 8);
            // A new sample rate is a new recording.
            running = false;
        }

        void param(uint32_t id, double v) override
        {
            if (id == recId) rec = v >= 0.5;
            if (id == autoId) autoRec = v >= 0.5;
            if (id == followId) followRecord = v >= 0.5;
        }

        void process(const webclap::Block& b) override
        {
            const auto& t = b.transport;
            const bool follows = autoRec && t.known && t.playing && (! followRecord || t.recording);
            const bool wanted = rec || follows;

            if (! running && wanted)
            {
                running = true;
                ++take;
                started = wantedUntil = position;
                add({ start, take, 0, position });
            }
            if (running)
            {
                if (wanted) wantedUntil = position + b.frames;
                // Only a transport that stops is held. Rec and AutoRec turned off end the take at once.
                const bool held = ! wasRec && autoRec && position - wantedUntil < holdSeconds * rate;
                if (wanted || held) addSound(b);
                else
                {
                    running = false;
                    add({ end, take, wantedUntil - started >= shortestSeconds * rate ? 1u : 0u, position });
                }
            }
            wasRec = rec;
            position += b.frames;
            if (! running && position - ticked >= rate / 4) { ticked = position; add({ tick, take, 0, position }); }
        }

        bool wantsIdle() override { return entries.ready() > 0; }

        void idle(webclap::Ui& ui) override
        {
            Entry e;
            while (entries.pop(e))
            {
                if (e.kind == sound)
                {
                    if (message.empty()) { first = e.position; message.resize(sizeof(Head)); }
                    else if (e.position != next) { flush(ui); first = e.position; message.resize(sizeof(Head)); }
                    float x = 0;
                    for (uint32_t i = 0; i < e.frames * 2; ++i)
                    {
                        samples.pop(x);
                        message.append((const char*) &x, sizeof(x));
                    }
                    next = e.position + e.frames;
                    soundTake = e.take;
                    if (message.size() >= sizeof(Head) + batch * 8) flush(ui);
                }
                else
                {
                    flush(ui);
                    const Head h { e.kind, e.take, e.position, (double) e.frames };
                    ui.send(&h, sizeof(h));
                }
            }
        }

    private:
        void add(const Entry& e) { entries.push(e); }

        void addSound(const webclap::Block& b)
        {
            // No room: the block is left out, and the page sees the hole in the positions.
            if (samples.space() < (size_t) b.frames * 2 || entries.space() < 4) return;
            for (int i = 0; i < b.frames; ++i) { samples.push(b.data[0][i]); samples.push(b.data[1][i]); }
            add({ sound, take, (uint32_t) b.frames, position });
        }

        void flush(webclap::Ui& ui)
        {
            if (message.empty()) return;
            const Head h { sound, soundTake, next, first };
            std::memcpy(message.data(), &h, sizeof(h));
            ui.send(message.data(), message.size());
            message.clear();
        }

        webclap::Ring<Entry> entries;
        webclap::Ring<float> samples;
        std::string message;
        double rate = 48000.0, position = 0, started = 0, wantedUntil = 0, ticked = 0, first = 0, next = 0;
        uint32_t take = 0, soundTake = 0;
        bool rec = false, wasRec = false, autoRec = true, followRecord = false, running = false;
    };
}

const webclap::Info& webclap::info()
{
    static const Info i { "eu.alienmind.dawcamweb", "DAWCamWeb", "alienmind", "0.1.0", "Records the camera and the screen with the sound",
        { { recId, "Rec", 0, 1, 0, true, "", false }, { autoId, "AutoRec", 0, 1, 1, true }, { followId, "Only while recording", 0, 1, 0, true },
          { oneFileId, "One file", 0, 1, 1, true }, { cornerId, "Corner", 0, 3, 3, true }, { sizeId, "Camera size", 10, 50, 25, true, "%" },
          { earlierId, "Picture earlier", -250, 250, 0, true, "ms" } },
        { "audio-effect", "utility", "stereo", "webdaw:camera", "webdaw:display-capture" } };
    return i;
}
std::unique_ptr<webclap::Module> webclap::create() { return std::make_unique<DawCamWeb>(); }
