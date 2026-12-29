// CLAP around one webclap::Module: ports, parameters, state, latency and the web page.
//
// Messages between plugin and page are ArrayBuffers. Byte 0 is the kind, bytes 1 to 3 are zero:
//   'H'                         page to plugin: I am ready
//   'I' json                    plugin to page: name and parameters
//   'P' u32 id, f64 value       both ways: a parameter
//   'M' bytes                   both ways: the module's own
#include "webclap.h"
#include <clap/clap.h>
#include <clap/ext/draft/webview.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>

// Written by scripts/build.mjs from the module's ui folder.
extern const unsigned char uiPage[];
extern const unsigned int uiPageSize;

using namespace webclap;

namespace
{
    constexpr char stateMagic[4] = { 'W', 'D', 'P', '1' };

    clap_plugin_descriptor_t& descriptor()
    {
        static std::vector<const char*> features;
        static clap_plugin_descriptor_t d = []
        {
            const auto& i = info();
            features = i.features;
            features.push_back(nullptr);
            clap_plugin_descriptor_t x {};
            x.clap_version = CLAP_VERSION_INIT;
            x.id = i.id; x.name = i.name; x.vendor = i.vendor; x.version = i.version; x.description = i.description;
            x.url = x.manual_url = x.support_url = "";
            x.features = features.data();
            return x;
        }();
        return d;
    }

    struct Plugin : Ui
    {
        clap_plugin_t clap {};
        const clap_host_t* host;
        const clap_host_webview_t* page = nullptr;
        std::unique_ptr<Module> module = create();
        struct Value { std::atomic<double> value; std::atomic<bool> toModule { true }, toHost { false }, toPage { false }; };
        std::vector<Value> values { info().params.size() };
        std::vector<float*> pointers;
        bool pageReady = false;

        explicit Plugin(const clap_host_t* h) : host(h)
        {
            for (size_t i = 0; i < values.size(); ++i)
                values[i].value = info().params[i].initial;
        }

        static Plugin& of(const clap_plugin_t* p) { return *(Plugin*) p->plugin_data; }

        static int indexOf(uint32_t id)
        {
            const auto& p = info().params;
            for (size_t i = 0; i < p.size(); ++i)
                if (p[i].id == id) return (int) i;
            return -1;
        }

        bool set(uint32_t id, double v)
        {
            const auto i = indexOf(id);
            if (i < 0 || ! std::isfinite(v)) return false;
            const auto& p = info().params[(size_t) i];
            v = v < p.min ? p.min : v > p.max ? p.max : v;
            if (p.stepped) v = std::round(v);
            values[(size_t) i].value = v;
            values[(size_t) i].toModule = true;
            return true;
        }

        // ---- audio thread
        void flushToModule()
        {
            for (size_t i = 0; i < values.size(); ++i)
                if (values[i].toModule.exchange(false))
                    module->param(info().params[i].id, values[i].value);
        }

        void event(const clap_event_header_t* e)
        {
            if (e->space_id != CLAP_CORE_EVENT_SPACE_ID || e->type != CLAP_EVENT_PARAM_VALUE) return;
            const auto* p = (const clap_event_param_value_t*) e;
            if (set(p->param_id, p->value))
                values[(size_t) indexOf(p->param_id)].toPage = true;
        }

        void sendToHost(const clap_output_events_t* out)
        {
            for (size_t i = 0; i < values.size(); ++i)
            {
                if (! values[i].toHost.exchange(false)) continue;
                clap_event_param_value_t e {};
                e.header = { sizeof(e), 0, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_PARAM_VALUE, 0 };
                e.param_id = info().params[i].id;
                e.note_id = -1; e.port_index = -1; e.channel = -1; e.key = -1;
                e.value = values[i].value;
                out->try_push(out, &e.header);
            }
        }

        clap_process_status process(const clap_process_t* p)
        {
            if (p->audio_inputs_count < 1 || p->audio_outputs_count < 1) return CLAP_PROCESS_ERROR;
            const auto& in = p->audio_inputs[0];
            auto& out = p->audio_outputs[0];
            if (in.data32 == nullptr || out.data32 == nullptr || out.channel_count < 2 || in.channel_count < 1) return CLAP_PROCESS_ERROR;

            for (uint32_t ch = 0; ch < 2; ++ch)
            {
                const auto* from = in.data32[ch < in.channel_count ? ch : 0];
                if (from != out.data32[ch]) std::memcpy(out.data32[ch], from, p->frames_count * sizeof(float));
            }

            Transport t;
            if (const auto* x = p->transport)
            {
                t.known = true;
                t.playing = (x->flags & CLAP_TRANSPORT_IS_PLAYING) != 0;
                t.recording = (x->flags & CLAP_TRANSPORT_IS_RECORDING) != 0;
                if (x->flags & CLAP_TRANSPORT_HAS_SECONDS_TIMELINE) t.seconds = (double) x->song_pos_seconds / CLAP_SECTIME_FACTOR;
                if (x->flags & CLAP_TRANSPORT_HAS_TEMPO) t.tempo = x->tempo;
            }

            // A block is cut where a parameter changes.
            const auto numEvents = p->in_events != nullptr ? p->in_events->size(p->in_events) : 0;
            uint32_t next = 0, at = 0;
            while (at < p->frames_count)
            {
                auto until = p->frames_count;
                for (; next < numEvents; ++next)
                {
                    const auto* e = p->in_events->get(p->in_events, next);
                    if (e->time > at) { until = e->time < until ? e->time : until; break; }
                    event(e);
                }
                flushToModule();
                float* part[2] = { out.data32[0] + at, out.data32[1] + at };
                auto here = t;
                if (t.playing && t.seconds >= 0.0) here.seconds += at / rate;
                module->process({ part, 2, (int) (until - at), here });
                at = until;
            }
            if (p->out_events != nullptr) sendToHost(p->out_events);
            if (module->wantsIdle() || pagePending()) host->request_callback(host);
            return CLAP_PROCESS_CONTINUE;
        }

        bool pagePending() const
        {
            for (auto& v : values) if (v.toPage) return true;
            return false;
        }

        double rate = 48000.0;

        // ---- main thread
        bool send(const void* data, size_t size) override
        {
            if (page == nullptr || ! pageReady) return false;
            std::string m("M\0\0\0", 4);
            m.append((const char*) data, size);
            return page->send(host, m.data(), (uint32_t) m.size());
        }

        void sendParam(size_t i)
        {
            char m[16] = { 'P' };
            const double v = values[i].value;
            std::memcpy(m + 4, &info().params[i].id, 4);
            std::memcpy(m + 8, &v, 8);
            page->send(host, m, sizeof(m));
        }

        void mainThread()
        {
            if (page != nullptr && pageReady)
                for (size_t i = 0; i < values.size(); ++i)
                    if (values[i].toPage.exchange(false)) sendParam(i);
            module->idle(*this);
        }

        bool receive(const uint8_t* m, uint32_t size)
        {
            if (size < 4) return false;
            if (m[0] == 'H') { pageReady = true; sendInit(); return true; }
            if (m[0] == 'P' && size == 16)
            {
                uint32_t id; double v;
                std::memcpy(&id, m + 4, 4);
                std::memcpy(&v, m + 8, 8);
                if (! set(id, v)) return false;
                values[(size_t) indexOf(id)].toHost = true;
                if (const auto* p = (const clap_host_params_t*) host->get_extension(host, CLAP_EXT_PARAMS)) p->request_flush(host);
                return true;
            }
            if (m[0] == 'M') { module->message(m + 4, size - 4, *this); return true; }
            return false;
        }

        static void quote(std::string& s, const char* text)
        {
            s += '"';
            for (; *text != 0; ++text)
            {
                if (*text == '"' || *text == '\\') s += '\\';
                if ((unsigned char) *text >= 32) s += *text;
            }
            s += '"';
        }

        void sendInit()
        {
            std::string s("I\0\0\0", 4);
            s += "{\"name\":"; quote(s, info().name);
            s += ",\"version\":"; quote(s, info().version);
            char n[200];
            std::snprintf(n, sizeof(n), ",\"sampleRate\":%.17g,\"params\":[", rate);
            s += n;
            for (size_t i = 0; i < values.size(); ++i)
            {
                const auto& p = info().params[i];
                s += i ? ",{\"name\":" : "{\"name\":"; quote(s, p.name);
                s += ",\"unit\":"; quote(s, p.unit);
                std::snprintf(n, sizeof(n), ",\"id\":%u,\"min\":%.17g,\"max\":%.17g,\"initial\":%.17g,\"value\":%.17g,\"stepped\":%s}",
                              p.id, p.min, p.max, p.initial, values[i].value.load(), p.stepped ? "true" : "false");
                s += n;
            }
            s += "]}";
            page->send(host, s.data(), (uint32_t) s.size());
        }
    };

    // ---- extensions
    uint32_t portCount(const clap_plugin_t*, bool) { return 1; }
    bool portGet(const clap_plugin_t*, uint32_t index, bool, clap_audio_port_info_t* i)
    {
        if (index != 0) return false;
        *i = {};
        std::snprintf(i->name, sizeof(i->name), "Main");
        i->flags = CLAP_AUDIO_PORT_IS_MAIN;
        i->channel_count = 2;
        i->port_type = CLAP_PORT_STEREO;
        i->in_place_pair = 0;
        return true;
    }
    const clap_plugin_audio_ports_t audioPorts { portCount, portGet };

    const clap_plugin_latency_t latencyExt { [](const clap_plugin_t* p) { return (uint32_t) Plugin::of(p).module->latency(); } };

    const clap_plugin_params_t paramsExt {
        [](const clap_plugin_t*) { return (uint32_t) info().params.size(); },
        [](const clap_plugin_t*, uint32_t index, clap_param_info_t* i)
        {
            if (index >= info().params.size()) return false;
            const auto& p = info().params[index];
            *i = {};
            i->id = p.id;
            i->flags = CLAP_PARAM_IS_AUTOMATABLE | (p.stepped ? CLAP_PARAM_IS_STEPPED : 0u);
            std::snprintf(i->name, sizeof(i->name), "%s", p.name);
            i->min_value = p.min; i->max_value = p.max; i->default_value = p.initial;
            return true;
        },
        [](const clap_plugin_t* p, clap_id id, double* v)
        {
            const auto i = Plugin::indexOf(id);
            if (i < 0) return false;
            *v = Plugin::of(p).values[(size_t) i].value;
            return true;
        },
        [](const clap_plugin_t*, clap_id id, double v, char* text, uint32_t size)
        {
            const auto i = Plugin::indexOf(id);
            if (i < 0) return false;
            const auto& p = info().params[(size_t) i];
            if (p.stepped && p.min == 0 && p.max == 1) std::snprintf(text, size, v >= 0.5 ? "On" : "Off");
            else std::snprintf(text, size, p.stepped ? "%.0f%s%s" : "%.2f%s%s", v, *p.unit ? " " : "", p.unit);
            return true;
        },
        [](const clap_plugin_t*, clap_id id, const char* text, double* v)
        {
            if (Plugin::indexOf(id) < 0) return false;
            char* end = nullptr;
            *v = std::strtod(text, &end);
            return end != text;
        },
        [](const clap_plugin_t* p, const clap_input_events_t* in, const clap_output_events_t* out)
        {
            auto& x = Plugin::of(p);
            for (uint32_t i = 0, n = in != nullptr ? in->size(in) : 0; i < n; ++i) x.event(in->get(in, i));
            x.flushToModule();
            if (out != nullptr) x.sendToHost(out);
        }
    };

    const clap_plugin_state_t stateExt {
        [](const clap_plugin_t* p, const clap_ostream_t* s)
        {
            auto& x = Plugin::of(p);
            std::string d(stateMagic, 4);
            const auto add = [&d](const auto& v) { d.append((const char*) &v, sizeof(v)); };
            uint32_t count = 0;
            for (const auto& p : info().params) count += p.saved;
            add(count);
            for (size_t i = 0; i < x.values.size(); ++i)
                if (info().params[i].saved) { add(info().params[i].id); add(x.values[i].value.load()); }
            d += x.module->save();
            for (size_t at = 0; at < d.size();)
            {
                const auto n = s->write(s, d.data() + at, d.size() - at);
                if (n <= 0) return false;
                at += (size_t) n;
            }
            return true;
        },
        [](const clap_plugin_t* p, const clap_istream_t* s)
        {
            auto& x = Plugin::of(p);
            std::string d;
            char part[4096];
            for (;;)
            {
                const auto n = s->read(s, part, sizeof(part));
                if (n < 0 || d.size() > (1u << 24)) return false;
                if (n == 0) break;
                d.append(part, (size_t) n);
            }
            uint32_t count = 0;
            if (d.size() < 8 || std::memcmp(d.data(), stateMagic, 4) != 0) return false;
            std::memcpy(&count, d.data() + 4, 4);
            if (count > (d.size() - 8) / 12) return false;
            for (uint32_t i = 0; i < count; ++i)   // unknown ids are from another version: skipped
            {
                uint32_t id; double v;
                std::memcpy(&id, d.data() + 8 + i * 12, 4);
                std::memcpy(&v, d.data() + 12 + i * 12, 8);
                if (x.set(id, v)) x.values[(size_t) Plugin::indexOf(id)].toPage = true;
            }
            x.module->load(d.substr(8 + count * 12));
            x.host->request_callback(x.host);
            return true;
        }
    };

    const clap_plugin_webview_t webviewExt {
        [](const clap_plugin_t*, char* uri, uint32_t capacity)
        {
            static const char page[] = "/index.html";
            if (uri != nullptr && capacity > 0) std::snprintf(uri, capacity, "%s", page);
            return (int32_t) sizeof(page);
        },
        [](const clap_plugin_t*, const char* path, char* mime, uint32_t capacity, const clap_ostream_t* s)
        {
            if (std::strcmp(path, "/index.html") != 0 && std::strcmp(path, "/") != 0) return false;
            std::snprintf(mime, capacity, "text/html;charset=utf-8");
            for (size_t at = 0; at < uiPageSize;)
            {
                const auto n = s->write(s, uiPage + at, uiPageSize - at);
                if (n <= 0) return false;
                at += (size_t) n;
            }
            return true;
        },
        [](const clap_plugin_t* p, const void* data, uint32_t size) { return Plugin::of(p).receive((const uint8_t*) data, size); }
    };

    const clap_plugin_t* makePlugin(const clap_plugin_factory_t*, const clap_host_t* host, const char* id)
    {
        if (std::strcmp(id, info().id) != 0) return nullptr;
        auto* x = new Plugin(host);
        auto& c = x->clap;
        c.desc = &descriptor();
        c.plugin_data = x;
        c.init = [](const clap_plugin_t* p)
        {
            auto& y = Plugin::of(p);
            y.page = (const clap_host_webview_t*) y.host->get_extension(y.host, CLAP_EXT_WEBVIEW);
            return true;
        };
        c.destroy = [](const clap_plugin_t* p) { delete &Plugin::of(p); };
        c.activate = [](const clap_plugin_t* p, double rate, uint32_t, uint32_t maxFrames)
        {
            auto& y = Plugin::of(p);
            y.rate = rate;
            y.module->prepare(rate, (int) maxFrames);
            for (auto& v : y.values) v.toModule = true;
            return true;
        };
        c.deactivate = [](const clap_plugin_t*) {};
        c.start_processing = [](const clap_plugin_t*) { return true; };
        c.stop_processing = [](const clap_plugin_t*) {};
        c.reset = [](const clap_plugin_t* p) { Plugin::of(p).module->reset(); };
        c.process = [](const clap_plugin_t* p, const clap_process_t* b) { return Plugin::of(p).process(b); };
        c.get_extension = [](const clap_plugin_t*, const char* name) -> const void*
        {
            const auto is = [name](const char* x) { return std::strcmp(name, x) == 0; };
            return is(CLAP_EXT_AUDIO_PORTS) ? (const void*) &audioPorts : is(CLAP_EXT_PARAMS) ? (const void*) &paramsExt
                 : is(CLAP_EXT_STATE) ? (const void*) &stateExt : is(CLAP_EXT_LATENCY) ? (const void*) &latencyExt
                 : is(CLAP_EXT_WEBVIEW) ? (const void*) &webviewExt : nullptr;
        };
        c.on_main_thread = [](const clap_plugin_t* p) { Plugin::of(p).mainThread(); };
        return &c;
    }

    const clap_plugin_factory_t factory {
        [](const clap_plugin_factory_t*) { return 1u; },
        [](const clap_plugin_factory_t*, uint32_t i) { return i == 0 ? (const clap_plugin_descriptor_t*) &descriptor() : nullptr; },
        makePlugin
    };
}

extern "C" CLAP_EXPORT const clap_plugin_entry_t clap_entry {
    CLAP_VERSION_INIT,
    [](const char*) { return true; },
    [] {},
    [](const char* id) -> const void* { return std::strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0 ? &factory : nullptr; }
};
