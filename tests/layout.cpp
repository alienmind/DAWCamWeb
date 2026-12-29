// Compiled, never run: the offsets in host/clap-host.js, checked against the CLAP headers for wasm32.
#include <clap/clap.h>
#include <cstddef>
#define AT(type, member, offset) static_assert(offsetof(type, member) == offset)
#define SIZE(type, size) static_assert(sizeof(type) == size)
AT(clap_plugin_entry_t, init, 12); AT(clap_plugin_entry_t, get_factory, 20);
AT(clap_plugin_factory_t, get_plugin_count, 0); AT(clap_plugin_factory_t, get_plugin_descriptor, 4); AT(clap_plugin_factory_t, create_plugin, 8);
AT(clap_plugin_descriptor_t, id, 12); AT(clap_plugin_descriptor_t, name, 16); AT(clap_plugin_descriptor_t, vendor, 20);
AT(clap_plugin_descriptor_t, version, 36); AT(clap_plugin_descriptor_t, features, 44);
AT(clap_plugin_t, init, 8); AT(clap_plugin_t, destroy, 12); AT(clap_plugin_t, activate, 16); AT(clap_plugin_t, deactivate, 20);
AT(clap_plugin_t, start_processing, 24); AT(clap_plugin_t, stop_processing, 28); AT(clap_plugin_t, reset, 32); AT(clap_plugin_t, process, 36);
AT(clap_plugin_t, get_extension, 40); AT(clap_plugin_t, on_main_thread, 44);
SIZE(clap_host_t, 48); AT(clap_host_t, name, 16); AT(clap_host_t, vendor, 20); AT(clap_host_t, url, 24); AT(clap_host_t, version, 28);
AT(clap_host_t, get_extension, 32); AT(clap_host_t, request_restart, 36); AT(clap_host_t, request_process, 40); AT(clap_host_t, request_callback, 44);
SIZE(clap_process_t, 40); AT(clap_process_t, steady_time, 0); AT(clap_process_t, frames_count, 8); AT(clap_process_t, transport, 12);
AT(clap_process_t, audio_inputs, 16); AT(clap_process_t, audio_outputs, 20); AT(clap_process_t, audio_inputs_count, 24);
AT(clap_process_t, audio_outputs_count, 28); AT(clap_process_t, in_events, 32); AT(clap_process_t, out_events, 36);
SIZE(clap_audio_buffer_t, 24); AT(clap_audio_buffer_t, data32, 0); AT(clap_audio_buffer_t, channel_count, 8);
SIZE(clap_event_header_t, 16); AT(clap_event_header_t, time, 4); AT(clap_event_header_t, space_id, 8); AT(clap_event_header_t, type, 10);
SIZE(clap_event_param_value_t, 48); AT(clap_event_param_value_t, param_id, 16); AT(clap_event_param_value_t, cookie, 20);
AT(clap_event_param_value_t, note_id, 24); AT(clap_event_param_value_t, port_index, 28); AT(clap_event_param_value_t, channel, 30);
AT(clap_event_param_value_t, key, 32); AT(clap_event_param_value_t, value, 40);
static_assert(CLAP_EVENT_PARAM_VALUE == 5 && CLAP_EVENT_TRANSPORT == 9 && CLAP_SECTIME_FACTOR == 1LL << 31);
static_assert(CLAP_TRANSPORT_HAS_TEMPO == 1 && CLAP_TRANSPORT_HAS_SECONDS_TIMELINE == 4 && CLAP_TRANSPORT_IS_PLAYING == 16 && CLAP_TRANSPORT_IS_RECORDING == 32);
SIZE(clap_event_transport_t, 104); AT(clap_event_transport_t, flags, 16); AT(clap_event_transport_t, song_pos_beats, 24);
AT(clap_event_transport_t, song_pos_seconds, 32); AT(clap_event_transport_t, tempo, 40);
SIZE(clap_param_info_t, 1320); AT(clap_param_info_t, id, 0); AT(clap_param_info_t, flags, 4); AT(clap_param_info_t, name, 12);
AT(clap_param_info_t, min_value, 1296); AT(clap_param_info_t, max_value, 1304); AT(clap_param_info_t, default_value, 1312);
AT(clap_plugin_params_t, count, 0); AT(clap_plugin_params_t, get_info, 4); AT(clap_plugin_params_t, get_value, 8); AT(clap_plugin_params_t, flush, 20);
AT(clap_plugin_state_t, save, 0); AT(clap_plugin_state_t, load, 4);
AT(clap_istream_t, read, 4); AT(clap_ostream_t, write, 4);
AT(clap_input_events_t, size, 4); AT(clap_input_events_t, get, 8); AT(clap_output_events_t, try_push, 4);
