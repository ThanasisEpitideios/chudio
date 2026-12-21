// The main component: a WebView (editor + panel) and the connection to audio.
//
// Communication with JavaScript uses JUCE events:
//   JS -> C++ : window.__JUCE__.backend.emitEvent("add", {...})
//   C++ -> JS : emitEventIfBrowserIsVisible("console", {...})
// Each script's controls can open in a window of their own (pop-out).
// All WebViews get the same events.
#pragma once

#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_gui_extra/juce_gui_extra.h>

#include "ChuckEngine.h"

#include <set>

class MainComponent : public juce::Component,
                      public juce::MenuBarModel,
                      public juce::ApplicationCommandTarget,
                      private juce::AudioIODeviceCallback,
                      private juce::ChangeListener,
                      private juce::Timer
{
public:
    MainComponent();
    ~MainComponent() override;

    void resized() override;

    // Quit: if a ChuGL window is open, closes it first and calls quit again once it has closed.
    bool readyToQuit();

    // ---- menus (on the Mac: the system menu bar; on Windows: inside the window) ----
    juce::StringArray getMenuBarNames() override;
    juce::PopupMenu getMenuForIndex (int index, const juce::String& name) override;
    void menuItemSelected (int, int) override {}

    juce::ApplicationCommandTarget* getNextCommandTarget() override { return nullptr; }
    void getAllCommands (juce::Array<juce::CommandID>& commands) override;
    void getCommandInfo (juce::CommandID id, juce::ApplicationCommandInfo& info) override;
    bool perform (const InvocationInfo& info) override;

private:
    // ---- WebView ----
    std::unique_ptr<juce::WebBrowserComponent> makeView (const juce::String& page);
    void handleEvent (const juce::String& id, const juce::var& payload);
    void broadcast (const juce::Identifier& id, const juce::var& payload);
    std::optional<juce::WebBrowserComponent::Resource> getResource (const juce::String& url);
    juce::File webDir() const;
    juce::File examplesDir() const;

    // ---- actions ----
    void compile (const juce::var& p, bool replace);
    void openFile();
    void openPath (const juce::File& f);
    void openDropped (const juce::var& p);   // files dropped on a window
    void saveFile (const juce::var& p);
    void showAudioSettings();
    void showChuginFolders();
    void applyChuginFolders (const juce::StringArray& folders);   // saves them and restarts the VM
    // the VM's classes and methods for the editor (autocomplete, hover); force: even if unchanged
    void sendTypes (bool force);
    bool handleMacShortcut (int keyCode, int mods);   // ⌘ keys by physical key (see MacMenu.h)
    void changeListenerCallback (juce::ChangeBroadcaster*) override;   // the audio device changed: remember it
    void togglePanelWindow (const juce::String& key, const juce::String& name);
    void sendPanelState();
    void setVmRunning (bool on);
    void startVm (int sampleRate);
    void applyTheme (const juce::String& theme);
    void applyLanguage (const juce::String& lang);
    juce::String tr (const char* key) const;      // a C++ text in the app's language
    void refreshMenus();
    void sendExamples();
    void sendAudioInfo();

    // ---- audio ----
    void audioDeviceIOCallbackWithContext (const float* const* in, int numIn,
                                           float* const* out, int numOut, int numSamples,
                                           const juce::AudioIODeviceCallbackContext&) override;
    void audioDeviceAboutToStart (juce::AudioIODevice* device) override;
    void audioDeviceStopped() override;

    void timerCallback() override;

    ChuckEngine engine;
    juce::AudioDeviceManager deviceManager;
    std::vector<float> inBuf, outBuf;
    static constexpr int kChannels = 2;

    std::unique_ptr<juce::WebBrowserComponent> view;
    std::map<juce::String, std::unique_ptr<juce::DocumentWindow>> panelWindows;   // per script
    juce::var lastScriptGroups;      // the main page's last "scriptGroups"
    juce::String theme { "dark" };   // dark | light | auto
    juce::String language { "en" };  // en | el
    juce::ApplicationCommandManager commandManager;
    std::unique_ptr<juce::PropertiesFile> settings;
    bool vmWanted = false;           // the user wants the VM running (off at launch: the VM button starts it)
    std::unique_ptr<juce::FileChooser> chooser;

    int ticks = 0;
    int lastTypeCount = -1;          // the type catalog last sent (sendTypes)
    int typesVersion = 0;
    std::string typesJson = "[]";    // served to the page as __types.json

    // ---- ChuGL ----
    // ChuGL runs its render loop on the main thread (ChucK's main thread hook).
    // We start it from the message thread; while it runs, GLFW also serves JUCE's events.
    // This loop runs only once per process, so the close button just hides the window.
    void runChugl();
    void closeChugl();
    static void chuglWindowHidden (void* self);
    bool otherChuglRunning (const std::string& exceptPath);
    bool chuglPending = false;       // runChugl has been posted
    bool chuglEnded = false;         // the loop has ended; it cannot restart
    bool quitAfterChugl = false;
    std::set<std::string> chuglPaths;   // files that use ChuGL (GG.)
    void* appDelegate = nullptr;     // (Mac) JUCE's delegate

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (MainComponent)
};
