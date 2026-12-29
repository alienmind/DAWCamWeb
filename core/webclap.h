// What a module implements. Everything CLAP lives in clap_entry.cpp; a module never sees it.
#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

namespace webclap
{
    struct Param
    {
        uint32_t id;            // never change it: saved in songs
        const char* name;
        double min, max, initial;
        bool stepped = false;   // whole numbers only; 0..1 is a switch
        const char* unit = "";
        bool saved = true;      // false: starts at its initial value each time, such as a record button
    };

    struct Info
    {
        const char *id, *name, *vendor, *version, *description;
        std::vector<Param> params;
        std::vector<const char*> features;   // CLAP features. "webdaw:camera" and "webdaw:display-capture" ask the page for access
    };

    struct Transport
    {
        bool known = false, playing = false, recording = false;
        double seconds = -1.0;   // at the first sample, below 0 when unknown
        double tempo = 0.0;
    };

    struct Block
    {
        float* const* data;      // in place: input on entry, output on return
        int channels, frames;
        Transport transport;
    };

    /** Messages to the page. Only valid inside idle() and message(). */
    struct Ui
    {
        virtual ~Ui() = default;
        virtual bool send(const void* data, size_t size) = 0;
    };

    /** One plugin instance. process() must not lock, allocate or wait. */
    class Module
    {
    public:
        virtual ~Module() = default;
        virtual void prepare(double sampleRate, int maxFrames) = 0;
        virtual void reset() {}
        virtual void process(const Block&) = 0;
        virtual int latency() const { return 0; }
        /** Audio thread, between two parts of a block, or before the first one. */
        virtual void param(uint32_t id, double value) { (void) id; (void) value; }
        /** Audio thread, after process(): true asks for idle(). */
        virtual bool wantsIdle() { return false; }
        /** Main thread. */
        virtual void idle(Ui&) {}
        virtual void message(const uint8_t*, size_t, Ui&) {}
        /** Main thread: state beyond the parameters. */
        virtual std::string save() { return {}; }
        virtual void load(const std::string&) {}
    };

    /** One writer thread, one reader thread, no locks. Size must be a power of two. */
    template <typename T>
    class Ring
    {
    public:
        void allocate(size_t size) { items.assign(size, T {}); head = tail = 0; }
        size_t ready() const { return head.load(std::memory_order_acquire) - tail.load(std::memory_order_acquire); }
        size_t space() const { return items.size() - ready(); }
        bool push(const T& x)
        {
            if (space() == 0) return false;
            const auto h = head.load(std::memory_order_relaxed);
            items[h & (items.size() - 1)] = x;
            head.store(h + 1, std::memory_order_release);
            return true;
        }
        bool pop(T& x)
        {
            if (ready() == 0) return false;
            const auto t = tail.load(std::memory_order_relaxed);
            x = items[t & (items.size() - 1)];
            tail.store(t + 1, std::memory_order_release);
            return true;
        }
    private:
        std::vector<T> items;
        std::atomic<size_t> head { 0 }, tail { 0 };
    };

    // Each module defines these two.
    const Info& info();
    std::unique_ptr<Module> create();
}
