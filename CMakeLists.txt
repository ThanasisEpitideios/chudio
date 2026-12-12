cmake_minimum_required(VERSION 3.22)
project(chudio VERSION 0.1.0 LANGUAGES C CXX)
if(APPLE)
  enable_language(OBJC OBJCXX)
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
if(APPLE)
  set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "")
endif()
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

# ---------------------------------------------------------------------------
# ChucK core as a static library (no RtAudio: JUCE provides the audio)
# ---------------------------------------------------------------------------
set(CK "${CMAKE_CURRENT_SOURCE_DIR}/deps/chuck/src/core")
set(CK_SOURCES
  chuck_yacc.c util_network.c util_raw.c util_xforms.c util_sndfile.c
  chuck_absyn.cpp chuck_parse.cpp chuck_errmsg.cpp chuck_frame.cpp chuck_symbol.cpp
  chuck_table.cpp chuck_vm.cpp chuck_instr.cpp chuck_scan.cpp chuck_type.cpp
  chuck_emit.cpp chuck_compile.cpp chuck_dl.cpp chuck_oo.cpp chuck_lang.cpp
  chuck_ugen.cpp chuck_otf.cpp chuck_stats.cpp chuck_shell.cpp chuck_io.cpp
  chuck.cpp chuck_carrier.cpp chuck_globals.cpp midiio_rtmidi.cpp rtmidi.cpp
  hidio_sdl.cpp ugen_osc.cpp ugen_filter.cpp ugen_stk.cpp ugen_xxx.cpp
  ulib_ai.cpp ulib_doc.cpp ulib_machine.cpp ulib_math.cpp ulib_std.cpp ulib_opsc.cpp
  util_buffers.cpp util_console.cpp util_math.cpp util_platforms.cpp util_string.cpp
  util_thread.cpp util_opsc.cpp util_serial.cpp util_hid.cpp uana_xform.cpp uana_extract.cpp
  lo/address.c lo/blob.c lo/bundle.c lo/message.c lo/method.c lo/pattern_match.c
  lo/send.c lo/server.c lo/server_thread.c lo/timetag.c)
list(TRANSFORM CK_SOURCES PREPEND "${CK}/")
add_library(chuck_core STATIC ${CK_SOURCES})
target_include_directories(chuck_core PUBLIC "${CK}" "${CK}/lo")
target_compile_definitions(chuck_core PRIVATE HAVE_CONFIG_H __USE_CHUCK_YACC__)
if(APPLE)
  target_compile_definitions(chuck_core PUBLIC __MACOSX_CORE__)
  target_link_libraries(chuck_core PUBLIC
    "-framework CoreAudio" "-framework CoreMIDI" "-framework CoreFoundation"
    "-framework IOKit" "-framework Carbon" "-framework AppKit" "-framework Foundation"
    "-F/System/Library/PrivateFrameworks" "-weak_framework MultitouchSupport")
elseif(WIN32)
  target_compile_definitions(chuck_core PUBLIC __PLATFORM_WIN32__ __WINDOWS_MM__ _CRT_SECURE_NO_WARNINGS)
  target_link_libraries(chuck_core PUBLIC winmm ws2_32 iphlpapi dsound dinput8 dxguid)
endif()
if(NOT MSVC)
  # ChucK's code produces many warnings: they are not ours
  target_compile_options(chuck_core PRIVATE -w)
else()
  target_compile_options(chuck_core PRIVATE /W0)
endif()

# ---------------------------------------------------------------------------
# The engine (ChucK only, no JUCE): used by the app and the tests
# ---------------------------------------------------------------------------
add_library(chudio_engine STATIC src/ChuckEngine.cpp)
target_include_directories(chudio_engine PUBLIC src)
target_link_libraries(chudio_engine PUBLIC chuck_core)

# Tests without an audio device (runs the VM by hand)
add_executable(engine_test tests/engine_test.cpp)
target_link_libraries(engine_test PRIVATE chudio_engine)

# ---------------------------------------------------------------------------
# The app
# ---------------------------------------------------------------------------
option(BUILD_APP "Build the Chudio app (needs JUCE)" ON)
if(NOT BUILD_APP)
  return()
endif()
add_subdirectory(deps/JUCE EXCLUDE_FROM_ALL)

juce_add_gui_app(Chudio
  PRODUCT_NAME "Chudio"
  COMPANY_NAME "Chudio"
  BUNDLE_ID "io.github.thanasisepitideios.chudio"
  # the Chudio icon; JUCE makes .icns / .ico from it
  ICON_BIG "${CMAKE_CURRENT_SOURCE_DIR}/assets/logo.png"
  ICON_SMALL "${CMAKE_CURRENT_SOURCE_DIR}/assets/logo-small.png"
  MICROPHONE_PERMISSION_ENABLED TRUE
  MICROPHONE_PERMISSION_TEXT "Chudio uses the audio input (adc).")
target_sources(Chudio PRIVATE src/Main.cpp src/MainComponent.cpp)
# The app must not export JUCE's symbols: plugins built with JUCE (loaded by chugins such as
# PluginHost) would otherwise bind to our copy of JUCE instead of their own, and crash.
set_target_properties(Chudio PROPERTIES
  C_VISIBILITY_PRESET hidden
  CXX_VISIBILITY_PRESET hidden
  OBJC_VISIBILITY_PRESET hidden
  OBJCXX_VISIBILITY_PRESET hidden
  VISIBILITY_INLINES_HIDDEN ON)
if(APPLE)
  target_sources(Chudio PRIVATE src/MacMenu.mm)
elseif(WIN32)
  target_sources(Chudio PRIVATE src/WinHelpers.cpp)
endif()
target_compile_definitions(Chudio PRIVATE
  JUCE_WEB_BROWSER=1
  JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
  JUCE_USE_CURL=0
  JUCE_APPLICATION_NAME_STRING="$<TARGET_PROPERTY:Chudio,JUCE_PRODUCT_NAME>"
  JUCE_APPLICATION_VERSION_STRING="$<TARGET_PROPERTY:Chudio,JUCE_VERSION>")
target_link_libraries(Chudio PRIVATE
  chudio_engine
  juce::juce_gui_extra
  juce::juce_audio_utils
  juce::juce_recommended_config_flags
  juce::juce_recommended_warning_flags)

# The web files (HTML/JS/Monaco) go next to the executable
if(APPLE)
  set(CHUDIO_WEB_DEST "$<TARGET_BUNDLE_CONTENT_DIR:Chudio>/Resources/web")
else()
  set(CHUDIO_WEB_DEST "$<TARGET_FILE_DIR:Chudio>/web")
endif()
# (a target that runs on every build, so changes only in web/ or examples/ reach the app)
add_custom_target(chudio_web ALL
  COMMAND ${CMAKE_COMMAND} -E copy_directory "${CMAKE_CURRENT_SOURCE_DIR}/web" "${CHUDIO_WEB_DEST}"
  COMMAND ${CMAKE_COMMAND} -E copy_directory "${CMAKE_CURRENT_SOURCE_DIR}/examples" "${CHUDIO_WEB_DEST}/../examples"
  COMMENT "Copy web/ and examples/ into the app"
  VERBATIM)
add_dependencies(chudio_web Chudio)
