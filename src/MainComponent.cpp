#include "MainComponent.h"

#include <map>
#if JUCE_MAC
 #include "MacMenu.h"
#elif JUCE_WINDOWS
 // WinHelpers.cpp
 void hookGlfwWindows (void (*onHide) (void*), void* context);
 bool glfwWindowFullscreen();
 void setGlfwLeaveFullscreen (void (*onLeave) (void*), void* context);
 static void leaveNativeFullscreen() {}   // Windows has no fullscreen with its own Space
 void showGlfwWindows();
 int closeGlfwWindows();
#else
 static void hookGlfwWindows (void (*) (void*), void*) {}
 static void leaveNativeFullscreen() {}
 static bool glfwWindowFullscreen() { return false; }
 static void setGlfwLeaveFullscreen (void (*) (void*), void*) {}
 static void showGlfwWindows() {}
 static int closeGlfwWindows() { return 0; }
#endif

using namespace juce;

namespace
{
const char* mimeFor (const String& ext)
{
    if (ext == "html") return "text/html";
    if (ext == "js")   return "text/javascript";
    if (ext == "css")  return "text/css";
    if (ext == "json") return "application/json";
    if (ext == "svg")  return "image/svg+xml";
    if (ext == "ttf")  return "font/ttf";
    if (ext == "png")  return "image/png";
    return "application/octet-stream";
}

var obj (std::initializer_list<std::pair<const char*, var>> props)
{
    auto* o = new DynamicObject();
    for (auto& [k, v] : props) o->setProperty (k, v);
    return var (o);
}

// ---- C++ texts (menus, dialogs): English and Greek ----
struct Text { const char* en; const char* el; };
const std::map<std::string, Text>& texts()
{
    static const std::map<std::string, Text> t {
        { "menu.file", { "File", "Αρχείο" } },
        { "menu.edit", { "Edit", "Επεξεργασία" } },
        { "menu.shred", { "Shreds", "Shreds" } },
        { "menu.view", { "View", "Προβολή" } },
        { "menu.help", { "Help", "Βοήθεια" } },
        { "menu.theme", { "Theme", "Θέμα" } },
        { "menu.language", { "Language", "Γλώσσα" } },
        { "cmd.new", { "New", "Νέο" } },
        { "cmd.open", { "Open...", "Άνοιγμα..." } },
        { "cmd.save", { "Save", "Αποθήκευση" } },
        { "cmd.saveAs", { "Save As...", "Αποθήκευση ως..." } },
        { "cmd.closeTab", { "Close Tab", "Κλείσιμο καρτέλας" } },
        { "cmd.undo", { "Undo", "Αναίρεση" } },
        { "cmd.redo", { "Redo", "Επανάληψη" } },
        { "cmd.cut", { "Cut", "Αποκοπή" } },
        { "cmd.copy", { "Copy", "Αντιγραφή" } },
        { "cmd.paste", { "Paste", "Επικόλληση" } },
        { "cmd.selectAll", { "Select All", "Επιλογή όλων" } },
        { "cmd.find", { "Find", "Εύρεση" } },
        { "cmd.findReplace", { "Find and Replace", "Εύρεση και αντικατάσταση" } },
        { "cmd.comment", { "Toggle Comment", "Σχόλιο on/off" } },
        { "cmd.add", { "Add Shred", "Add shred" } },
        { "cmd.replace", { "Replace Shred", "Replace shred" } },
        { "cmd.remove", { "Remove Shred", "Remove shred" } },
        { "cmd.removeAll", { "Remove All Shreds", "Remove όλων των shreds" } },
        { "cmd.vmStart", { "Start VM", "Start VM" } },
        { "cmd.vmStop", { "Stop VM", "Stop VM" } },
        { "cmd.audioSettings", { "Audio Settings...", "Ρυθμίσεις ήχου..." } },
        { "cmd.themeDark", { "Dark", "Σκούρο" } },
        { "cmd.themeLight", { "Light", "Ανοιχτό" } },
        { "cmd.themeAuto", { "System", "Όπως το σύστημα" } },
        { "cmd.popout", { "Pop Out Controls", "Controls σε ξεχωριστό παράθυρο" } },
        { "cmd.clearConsole", { "Clear Console", "Καθαρισμός κονσόλας" } },
        { "cmd.chuckReference", { "ChucK Reference", "Τεκμηρίωση του ChucK" } },
        { "dlg.open", { "Open ChucK file", "Άνοιγμα αρχείου ChucK" } },
        { "dlg.save", { "Save", "Αποθήκευση" } },
        { "dlg.audio", { "Audio Settings", "Ρυθμίσεις ήχου" } },
        { "audio.none", { "no device", "καμία συσκευή" } },
        { "audio.missing", { "[chudio] the last audio device (%s) was not found: choose one in Audio Settings\n",
                             "[chudio] η τελευταία συσκευή ήχου (%s) δεν βρέθηκε: διάλεξε μία στις Ρυθμίσεις ήχου\n" } },
        { "vm.stoppedAdd", { "The VM is stopped: press VM (top bar) to start it.",
                             "Η VM είναι σταματημένη: πάτα VM (πάνω μπάρα) για να ξεκινήσει." } },
    };
    return t;
}

// ---- menu commands ----
// js: the command's name in JavaScript (COMMANDS in app.js); empty: C++ runs it
enum Cmd
{
    cmdNew = 0x2001, cmdOpen, cmdSave, cmdSaveAs, cmdCloseTab,
    cmdUndo, cmdRedo, cmdCut, cmdCopy, cmdPaste, cmdSelectAll, cmdFind, cmdFindReplace, cmdComment,
    cmdAdd, cmdReplace, cmdRemove, cmdRemoveAll, cmdVm, cmdAudioSettings,
    cmdThemeDark, cmdThemeLight, cmdThemeAuto, cmdLangEn, cmdLangEl, cmdPopout, cmdClearConsole,
    cmdChuckReference
};
struct CmdDef { Cmd id; const char* text; const char* js; int key; int mods; };
const std::vector<CmdDef>& commandDefs()
{
    const int C = ModifierKeys::commandModifier, S = ModifierKeys::shiftModifier, A = ModifierKeys::altModifier;
    static const std::vector<CmdDef> d {
        { cmdNew, "cmd.new", "new", 'n', C },
        { cmdOpen, "cmd.open", "open", 'o', C },
        { cmdSave, "cmd.save", "save", 's', C },
        { cmdSaveAs, "cmd.saveAs", "saveAs", 's', C | S },
        { cmdCloseTab, "cmd.closeTab", "closeTab", 'w', C },
        { cmdUndo, "cmd.undo", "undo", 'z', C },
        { cmdRedo, "cmd.redo", "redo", 'z', C | S },
        { cmdCut, "cmd.cut", "cut", 'x', C },
        { cmdCopy, "cmd.copy", "copy", 'c', C },
        { cmdPaste, "cmd.paste", "paste", 'v', C },
        { cmdSelectAll, "cmd.selectAll", "selectAll", 'a', C },
        { cmdFind, "cmd.find", "find", 'f', C },
        { cmdFindReplace, "cmd.findReplace", "findReplace", 'f', C | A },
        { cmdComment, "cmd.comment", "comment", '/', C },
        { cmdAdd, "cmd.add", "add", KeyPress::returnKey, C },
        { cmdReplace, "cmd.replace", "replace", '\\', C },
        { cmdRemove, "cmd.remove", "remove", KeyPress::backspaceKey, C },
        { cmdRemoveAll, "cmd.removeAll", "removeAll", '.', C },
        { cmdVm, "cmd.vmStop", "vmToggle", 0, 0 },
        { cmdAudioSettings, "cmd.audioSettings", "", ',', C },
        { cmdThemeDark, "cmd.themeDark", "", 0, 0 },
        { cmdThemeLight, "cmd.themeLight", "", 0, 0 },
        { cmdThemeAuto, "cmd.themeAuto", "", 0, 0 },
        { cmdLangEn, "", "", 0, 0 },
        { cmdLangEl, "", "", 0, 0 },
        { cmdPopout, "cmd.popout", "popout", 'p', C | S },
        { cmdClearConsole, "cmd.clearConsole", "clearConsole", 'k', C },
        { cmdChuckReference, "cmd.chuckReference", "", 0, 0 },
    };
    return d;
}
const CmdDef* findCmd (CommandID id)
{
    for (auto& c : commandDefs()) if (c.id == id) return &c;
    return nullptr;
}

// A window with one script's controls (pop-out)
class PanelWindow : public DocumentWindow
{
public:
    PanelWindow (const String& title, Colour bg, std::unique_ptr<WebBrowserComponent> v, std::function<void()> onClose)
        : DocumentWindow (title, bg, DocumentWindow::allButtons),
          closed (std::move (onClose))
    {
        setUsingNativeTitleBar (true);
        setContentOwned (v.release(), false);
        setResizable (true, true);
        centreWithSize (380, 640);
        setVisible (true);
    }

    WebBrowserComponent* browser() { return dynamic_cast<WebBrowserComponent*> (getContentComponent()); }
    void closeButtonPressed() override { MessageManager::callAsync (closed); }

private:
    std::function<void()> closed;
};
} // namespace

//==============================================================================
// The app used to be called "ChucK Studio": the first time Chudio runs, it takes over the old
// settings and the WebView's data (open tabs, control settings). The old files are left in place.
static void moveDataFromOldName (const PropertiesFile::Options& po)
{
    auto newFile = po.getDefaultFile();
    PropertiesFile::Options old = po;
    old.applicationName = old.folderName = "ChucK Studio";
    auto oldFile = old.getDefaultFile();
    if (! newFile.existsAsFile() && oldFile.existsAsFile())
    {
        newFile.getParentDirectory().createDirectory();
        oldFile.copyFileTo (newFile);
    }
   #if JUCE_MAC
    // WKWebView keeps its data per bundle id
    auto webkit = File::getSpecialLocation (File::userHomeDirectory).getChildFile ("Library/WebKit");
    auto oldDir = webkit.getChildFile ("org.chuckstudio.app");
    auto newDir = webkit.getChildFile ("io.github.thanasisepitideios.chudio");   // = BUNDLE_ID in CMakeLists.txt
    if (oldDir.isDirectory() && ! newDir.exists())
        oldDir.copyDirectoryTo (newDir);
   #endif
}

MainComponent::MainComponent()
{
    // app settings (theme, language, audio device)
    PropertiesFile::Options po;
    po.applicationName = "Chudio";
    po.folderName = "Chudio";
    po.filenameSuffix = "settings";
    po.osxLibrarySubFolder = "Application Support";
    moveDataFromOldName (po);
    settings = std::make_unique<PropertiesFile> (po);
    theme = settings->getValue ("theme", "dark");
    applyTheme (theme);
    language = settings->getValue ("language", "en");

    // menus
    commandManager.registerAllCommandsForTarget (this);
    commandManager.getKeyMappings()->resetToDefaultMappings();
    commandManager.setFirstCommandTarget (this);
    refreshMenus();

    view = makeView ("index.html");
    addAndMakeVisible (*view);
    setSize (1280, 800);

    // audio: 2 inputs, 2 outputs. The last device chosen in Audio Settings; the system default
    // only the first time. If the last one is missing (e.g. unplugged), we do not fall back to
    // the computer's speakers on our own: no device, and Audio Settings opens to choose one.
    std::unique_ptr<XmlElement> saved;
    if (auto xmlText = settings->getValue ("audioDevice"); xmlText.isNotEmpty())
        saved = parseXML (xmlText);
    auto err = deviceManager.initialise (kChannels, kChannels, saved.get(), saved == nullptr);
    if (err.isNotEmpty() && saved != nullptr)
    {
        auto name = saved->getStringAttribute ("audioOutputDeviceName",
                                               saved->getStringAttribute ("audioDeviceName"));
        engine.appendConsole (tr ("audio.missing").replace ("%s", name).toRawUTF8());
        MessageManager::callAsync ([this] { showAudioSettings(); });
    }
    else if (err.isNotEmpty())
        engine.appendConsole (("[chudio] audio: " + err + "\n").toRawUTF8());
    deviceManager.addChangeListener (this);
    deviceManager.addAudioCallback (this);

   #if JUCE_MAC
    // With an English keyboard, ⌘A/⌘C/⌘S... never reached the commands (nor the editor): the keys
    // were lost between the window, the WebView and the menu. With a Greek one they reached the
    // editor only because no menu item matched "⌘α". We catch ⌘ keys first, by physical key.
    installMacShortcutMonitor ([] (int keyCode, int mods, void* ctx)
                               { return static_cast<MainComponent*> (ctx)->handleMacShortcut (keyCode, mods); }, this);
   #endif

    startTimerHz (30);
}

MainComponent::~MainComponent()
{
    stopTimer();
   #if JUCE_MAC
    stopMacRunLoopTimer();
    MenuBarModel::setMacMainMenu (nullptr);
   #endif
    deviceManager.removeChangeListener (this);
    deviceManager.removeAudioCallback (this);
    deviceManager.closeAudioDevice();
    panelWindows.clear();
}

void MainComponent::resized()
{
    view->setBounds (getLocalBounds());
}

//==============================================================================
// WebView
//==============================================================================
File MainComponent::webDir() const
{
    // for development: CHUDIO_WEB=/path/to/web (changes without a rebuild)
    auto env = SystemStats::getEnvironmentVariable ("CHUDIO_WEB", {});
    if (env.isNotEmpty() && File (env).isDirectory()) return File (env);
   #if JUCE_MAC
    return File::getSpecialLocation (File::currentApplicationFile).getChildFile ("Contents/Resources/web");
   #else
    return File::getSpecialLocation (File::currentExecutableFile).getParentDirectory().getChildFile ("web");
   #endif
}

File MainComponent::examplesDir() const
{
    return webDir().getSiblingFile ("examples");
}

std::optional<WebBrowserComponent::Resource> MainComponent::getResource (const String& url)
{
    auto path = url.upToFirstOccurrenceOf ("?", false, false).fromFirstOccurrenceOf ("/", false, false);
    if (path.isEmpty()) path = "index.html";
    auto root = webDir();
    auto f = root.getChildFile (path);
    if (! f.isAChildOf (root) || ! f.existsAsFile())
    {
        DBG ("resource not found: " << url);
        if (SystemStats::getEnvironmentVariable ("CHUDIO_DEBUG", {}).isNotEmpty())
            std::fprintf (stderr, "[chudio] resource not found: %s (root %s)\n", url.toRawUTF8(), root.getFullPathName().toRawUTF8());
        return std::nullopt;
    }
    if (SystemStats::getEnvironmentVariable ("CHUDIO_DEBUG", {}).isNotEmpty())
        std::fprintf (stderr, "[chudio] serve %s\n", url.toRawUTF8());

    MemoryBlock mb;
    if (! f.loadFileAsData (mb)) return std::nullopt;
    WebBrowserComponent::Resource r;
    r.data.resize (mb.getSize());
    std::memcpy (r.data.data(), mb.getData(), mb.getSize());
    r.mimeType = mimeFor (f.getFileExtension().trimCharactersAtStart (".").toLowerCase());
    return r;
}

std::unique_ptr<WebBrowserComponent> MainComponent::makeView (const String& page)
{
    auto opts = WebBrowserComponent::Options {}
        .withBackend (WebBrowserComponent::Options::Backend::webview2)
        // Windows: the WebView's data (open tabs, control settings) in %APPDATA%\Chudio, not in
        // the temp folder, which Windows may clean up
        .withWinWebView2Options (WebBrowserComponent::Options::WinWebView2 {}
            .withUserDataFolder (File::getSpecialLocation (File::userApplicationDataDirectory)
                                     .getChildFile ("Chudio").getChildFile ("WebView2")))
        .withNativeIntegrationEnabled()
        .withKeepPageLoadedWhenBrowserIsHidden()
        .withResourceProvider ([this] (const String& url) { return getResource (url); });

    for (auto id : { "ready", "add", "replace", "remove", "removeAll", "setValue", "setElement", "setArray", "trigger", "open", "openPath",
                     "save", "audioSettings", "popout", "vm", "setTheme", "scriptGroups", "jsError",
                     "clipboardSet", "clipboardGet" })
    {
        String name (id);
        opts = opts.withEventListener (name, [this, name] (const var& p) { handleEvent (name, p); });
    }

    auto v = std::make_unique<WebBrowserComponent> (opts);
    v->goToURL (WebBrowserComponent::getResourceProviderRoot() + page);
    return v;
}

void MainComponent::broadcast (const Identifier& id, const var& payload)
{
    view->emitEventIfBrowserIsVisible (id, payload);
    for (auto& [key, w] : panelWindows)
        if (auto* b = static_cast<PanelWindow*> (w.get())->browser())
            b->emitEventIfBrowserIsVisible (id, payload);
}

void MainComponent::handleEvent (const String& id, const var& p)
{
    if (id == "ready")
    {
        sendExamples();
        sendAudioInfo();
        broadcast ("theme", obj ({ { "theme", theme } }));
        broadcast ("lang", obj ({ { "lang", language } }));
        sendPanelState();
        if (! lastScriptGroups.isVoid()) broadcast ("scriptGroups", lastScriptGroups);
    }
    else if (id == "add")        compile (p, false);
    else if (id == "replace")    compile (p, true);
    else if (id == "remove")
    {
        // from a tab: only if the shred still belongs to this file; from the shred list: always
        auto path = p["path"].toString();
        auto id = (uint64_t) (int64) p["shred"];
        auto owner = path.isNotEmpty() ? path.toStdString() : engine.pathOf (id);
        if (! engine.remove (id, path.toStdString()))
        {
            if (path.isNotEmpty())
                engine.appendConsole ("[chudio] nothing to remove: this tab's shred is no longer running\n");
        }
        else if (chuglPaths.count (owner) > 0 && ! otherChuglRunning (owner))
        {
            leaveNativeFullscreen();
            engine.clearChuglScene (glfwWindowFullscreen());
        }   // ChuGL objects do not go away on their own
    }
    else if (id == "removeAll")
    {
        if (engine.mainThreadHookRunning()) leaveNativeFullscreen();
        engine.removeAll (glfwWindowFullscreen());
    }
    else if (id == "setValue")   engine.setGlobal (p["name"].toString().toStdString(), (double) p["value"]);
    else if (id == "setArray")
    {
        std::vector<double> values;
        if (auto* a = p["values"].getArray()) for (auto& v : *a) values.push_back ((double) v);
        engine.setGlobalArray (p["name"].toString().toStdString(), std::move (values));
    }
    else if (id == "setElement") engine.setGlobalElement (p["name"].toString().toStdString(), (int) p["index"], (double) p["value"]);
    else if (id == "trigger")    engine.triggerEvent (p["name"].toString().toStdString());
    else if (id == "open")       openFile();
    else if (id == "openPath")   openPath (File (p["path"].toString()));
    else if (id == "save")       saveFile (p);
    else if (id == "audioSettings") showAudioSettings();
    else if (id == "popout")     togglePanelWindow (p["key"].toString(), p["name"].toString());
    else if (id == "vm")         setVmRunning ((bool) p["on"]);
    else if (id == "setTheme")   applyTheme (p["theme"].toString());
    else if (id == "clipboardSet") SystemClipboard::copyTextToClipboard (p["text"].toString());
    else if (id == "clipboardGet") broadcast ("clipboardText", obj ({ { "text", SystemClipboard::getTextFromClipboard() } }));
    else if (id == "jsError")    engine.appendConsole (("[chudio] js error: " + p["text"].toString() + "\n").toRawUTF8());
    else if (id == "scriptGroups")
    {
        // the main page knows which globals belong to which script; pop-out windows learn it from here
        lastScriptGroups = p;
        broadcast ("scriptGroups", p);
    }
}

//==============================================================================
// Actions
//==============================================================================
void MainComponent::compile (const var& p, bool replace)
{
    auto code = p["code"].toString().toStdString();
    auto path = p["path"].toString();
    if (path.isEmpty()) path = p["name"].toString();
    auto shred = (uint64_t) (int64) p["shred"];

    if (! engine.isInit())
    {
        engine.appendConsole (("[chudio] " + tr ("vm.stoppedAdd") + "\n").toRawUTF8());
        broadcast ("compiled", obj ({ { "tab", p["tab"] }, { "ok", false }, { "replace", false },
                                      { "shreds", Array<var>() }, { "errors", tr ("vm.stoppedAdd") } }));
        return;
    }

    // a ChuGL script: shows the hidden window again
    if (p["code"].toString().contains ("GG."))
    {
        chuglPaths.insert (path.toStdString());
        if (engine.mainThreadHookRunning()) showGlfwWindows();
        else if (chuglEnded)
            engine.appendConsole ("[chudio] ChuGL can open its window once per session: restart Chudio to use ChuGL again\n");
    }

    // ChuGL: when replace concerns the only graphics script, the scene is cleared between
    bool clearScene = chuglPaths.count (path.toStdString()) > 0 && ! otherChuglRunning (path.toStdString());
    auto r = (replace && shred > 0) ? engine.replace (shred, code, path.toStdString(), "", clearScene)
                                    : engine.add (code, path.toStdString());
    Array<var> ids;
    for (auto i : r.shredIds) ids.add ((int64) i);
    broadcast ("compiled", obj ({ { "tab", p["tab"] },
                                  { "ok", r.ok },
                                  { "replace", replace && r.replaced },
                                  { "shreds", ids },
                                  { "errors", String (r.errors) } }));
    engine.requestStatus();
}

void MainComponent::openFile()
{
    chooser = std::make_unique<FileChooser> (tr ("dlg.open"), examplesDir(), "*.ck");
    chooser->launchAsync (FileBrowserComponent::openMode | FileBrowserComponent::canSelectFiles,
                          [this] (const FileChooser& fc)
                          {
                              auto f = fc.getResult();
                              if (f.existsAsFile()) openPath (f);
                          });
}

void MainComponent::openPath (const File& f)
{
    if (! f.existsAsFile()) return;
    broadcast ("opened", obj ({ { "name", f.getFileName() },
                                { "path", f.getFullPathName() },
                                { "code", f.loadFileAsString() } }));
}

void MainComponent::saveFile (const var& p)
{
    auto write = [this, p] (const File& f)
    {
        bool ok = f.replaceWithText (p["code"].toString());
        broadcast ("saved", obj ({ { "tab", p["tab"] }, { "ok", ok },
                                   { "name", f.getFileName() }, { "path", f.getFullPathName() } }));
    };

    File existing (p["path"].toString());
    if (! (bool) p["saveAs"] && File::isAbsolutePath (p["path"].toString()) && existing.getParentDirectory().isDirectory())
    {
        write (existing);
        return;
    }
    auto start = File::getSpecialLocation (File::userDocumentsDirectory).getChildFile (p["name"].toString());
    chooser = std::make_unique<FileChooser> (tr ("dlg.save"), start, "*.ck");
    chooser->launchAsync (FileBrowserComponent::saveMode | FileBrowserComponent::canSelectFiles
                              | FileBrowserComponent::warnAboutOverwriting,
                          [write] (const FileChooser& fc)
                          {
                              auto f = fc.getResult();
                              if (f != File()) write (f.withFileExtension ("ck"));
                          });
}

void MainComponent::showAudioSettings()
{
    auto* sel = new AudioDeviceSelectorComponent (deviceManager, 0, kChannels, 1, kChannels,
                                                  false, false, true, false);
    sel->setSize (520, 420);
    DialogWindow::LaunchOptions o;
    o.content.setOwned (sel);
    o.dialogTitle = tr ("dlg.audio");
    o.useNativeTitleBar = true;
    o.resizable = false;
    o.launchAsync();
}

bool MainComponent::handleMacShortcut (int keyCode, int mods)
{
    // only for our windows (not dialogs, file choosers or the ChuGL window)
    auto* top = dynamic_cast<TopLevelWindow*> (getTopLevelComponent());
    bool mainActive = top != nullptr && top->isActiveWindow();
    bool panelActive = false;
    for (auto& [key, w] : panelWindows) if (w->isActiveWindow()) panelActive = true;
    if (! mainActive && ! panelActive) return false;

    // macOS virtual key codes (kVK_ANSI_*): the physical key, whatever the keyboard language
    static const std::map<int, int> keyOf {
        { 0, 'a' }, { 1, 's' }, { 3, 'f' }, { 6, 'z' }, { 7, 'x' }, { 8, 'c' }, { 9, 'v' }, { 13, 'w' },
        { 31, 'o' }, { 35, 'p' }, { 40, 'k' }, { 45, 'n' }, { 44, '/' }, { 42, '\\' }, { 47, '.' }, { 43, ',' },
        { 36, KeyPress::returnKey }, { 76, KeyPress::returnKey }, { 51, KeyPress::backspaceKey },
    };
    auto it = keyOf.find (keyCode);
    if (it == keyOf.end()) return false;
    int want = ModifierKeys::commandModifier | ((mods & 2) ? ModifierKeys::shiftModifier : 0)
             | ((mods & 4) ? ModifierKeys::altModifier : 0) | ((mods & 8) ? ModifierKeys::ctrlModifier : 0);
    for (auto& c : commandDefs())
    {
        if (c.key != it->second || c.mods != want) continue;
        bool edit = c.id == cmdCut || c.id == cmdCopy || c.id == cmdPaste || c.id == cmdSelectAll
                 || c.id == cmdUndo || c.id == cmdRedo;
        if (panelActive && ! edit) return false;   // a pop-out window: only its edit commands
        ApplicationCommandTarget::InvocationInfo info (c.id);
        info.invocationMethod = ApplicationCommandTarget::InvocationInfo::fromKeyPress;
        commandManager.invoke (info, false);
        return true;
    }
    return false;
}

void MainComponent::changeListenerCallback (ChangeBroadcaster*)
{
    // only a working device is remembered: a missing one must not erase the last choice
    if (deviceManager.getCurrentAudioDevice() == nullptr) return;
    if (auto xml = deviceManager.createStateXml())
    {
        settings->setValue ("audioDevice", xml->toString (XmlElement::TextFormat().singleLine()));
        settings->saveIfNeeded();
    }
    sendAudioInfo();
}

void MainComponent::togglePanelWindow (const String& key, const String& name)
{
    if (key.isEmpty()) return;
    auto it = panelWindows.find (key);
    if (it != panelWindows.end())
    {
        panelWindows.erase (it);
    }
    else
    {
        // the key (usually a file path) as hex UTF-8: passes intact through the URL to every WebView
        auto utf8 = key.toUTF8();
        auto page = "index.html?view=panel&script="
                    + String::toHexString (utf8.getAddress(), (int) utf8.sizeInBytes() - 1, 0);
        auto title = String::fromUTF8 ("Chudio · ") + (name.isNotEmpty() ? name : key);
        auto bg = theme == "light" ? Colour (0xffffffff) : Colour (0xff1e1e1e);
        panelWindows[key] = std::make_unique<PanelWindow> (title, bg, makeView (page),
            [this, key]
            {
                panelWindows.erase (key);
                sendPanelState();
            });
    }
    sendPanelState();
}

void MainComponent::sendPanelState()
{
    Array<var> open;
    for (auto& [key, w] : panelWindows) open.add (key);
    broadcast ("panelState", obj ({ { "open", open } }));
}

void MainComponent::applyTheme (const String& t)
{
    theme = (t == "light" || t == "auto") ? t : String ("dark");
    settings->setValue ("theme", theme);
    settings->saveIfNeeded();
   #if JUCE_MAC
    setMacAppearance (theme == "light" ? 1 : theme == "dark" ? 2 : 0);
   #endif
    if (view) broadcast ("theme", obj ({ { "theme", theme } }));
    refreshMenus();
}

void MainComponent::applyLanguage (const String& l)
{
    language = (l == "el") ? String ("el") : String ("en");
    settings->setValue ("language", language);
    settings->saveIfNeeded();
    broadcast ("lang", obj ({ { "lang", language } }));
    refreshMenus();
}

String MainComponent::tr (const char* key) const
{
    auto it = texts().find (key);
    if (it == texts().end()) return key;
    return String::fromUTF8 (language == "el" ? it->second.el : it->second.en);
}

//==============================================================================
// Menus
//==============================================================================
void MainComponent::refreshMenus()
{
    if (commandManager.getNumCommands() == 0) return;   // (before the commands are registered)
    menuItemsChanged();
   #if JUCE_MAC
    // in the app menu (Chudio ▸), like "Settings" in Mac apps
    PopupMenu extra;
    extra.addCommandItem (&commandManager, cmdAudioSettings);
    MenuBarModel::setMacMainMenu (this, &extra);
   #endif
}

StringArray MainComponent::getMenuBarNames()
{
    return { tr ("menu.file"), tr ("menu.edit"), tr ("menu.shred"), tr ("menu.view"), tr ("menu.help") };
}

PopupMenu MainComponent::getMenuForIndex (int index, const String&)
{
    PopupMenu m;
    auto add = [&] (Cmd c) { m.addCommandItem (&commandManager, c); };
    switch (index)
    {
        case 0: add (cmdNew); add (cmdOpen); m.addSeparator(); add (cmdSave); add (cmdSaveAs);
                m.addSeparator(); add (cmdCloseTab); break;
        case 1: add (cmdUndo); add (cmdRedo); m.addSeparator(); add (cmdCut); add (cmdCopy); add (cmdPaste);
                add (cmdSelectAll); m.addSeparator(); add (cmdFind); add (cmdFindReplace); m.addSeparator();
                add (cmdComment); break;
        case 2: add (cmdAdd); add (cmdReplace); add (cmdRemove); add (cmdRemoveAll); m.addSeparator();
                add (cmdVm); add (cmdAudioSettings); break;
        case 3:
        {
            PopupMenu themes, langs;
            for (auto c : { cmdThemeDark, cmdThemeLight, cmdThemeAuto }) themes.addCommandItem (&commandManager, c);
            for (auto c : { cmdLangEn, cmdLangEl }) langs.addCommandItem (&commandManager, c);
            m.addSubMenu (tr ("menu.theme"), themes);
            m.addSubMenu (tr ("menu.language"), langs);
            m.addSeparator(); add (cmdPopout); add (cmdClearConsole);
            break;
        }
        case 4: add (cmdChuckReference); break;
        default: break;
    }
    return m;
}

void MainComponent::getAllCommands (Array<CommandID>& commands)
{
    for (auto& c : commandDefs()) commands.add (c.id);
}

void MainComponent::getCommandInfo (CommandID id, ApplicationCommandInfo& info)
{
    auto* c = findCmd (id);
    if (c == nullptr) return;
    String name = *c->text ? tr (c->text) : String();
    if (id == cmdLangEn) name = "English";
    if (id == cmdLangEl) name = String::fromUTF8 ("Ελληνικά");
    if (id == cmdVm) name = tr (engine.isInit() ? "cmd.vmStop" : "cmd.vmStart");
    info.setInfo (name, name, "Chudio", 0);
    if (c->key != 0) info.addDefaultKeypress (c->key, ModifierKeys (c->mods));
    if (id == cmdThemeDark)  info.setTicked (theme == "dark");
    if (id == cmdThemeLight) info.setTicked (theme == "light");
    if (id == cmdThemeAuto)  info.setTicked (theme == "auto");
    if (id == cmdLangEn)     info.setTicked (language == "en");
    if (id == cmdLangEl)     info.setTicked (language == "el");
}

bool MainComponent::perform (const InvocationInfo& info)
{
    auto* c = findCmd (info.commandID);
    if (c == nullptr) return false;

    switch (info.commandID)
    {
        case cmdAudioSettings:  showAudioSettings(); return true;
        case cmdThemeDark:      applyTheme ("dark"); return true;
        case cmdThemeLight:     applyTheme ("light"); return true;
        case cmdThemeAuto:      applyTheme ("auto"); return true;
        case cmdLangEn:         applyLanguage ("en"); return true;
        case cmdLangEl:         applyLanguage ("el"); return true;
        case cmdChuckReference: URL ("https://chuck.stanford.edu/doc/reference/").launchInDefaultBrowser(); return true;
        default: break;
    }
    // the rest run in the page (they need the tab, the editor, etc.). Cut/Copy/Paste/Select All too:
    // the system's own edit actions (selectAll: etc.) do not reach the Monaco editor, so with the
    // menu (and with shortcuts the menu catches, e.g. ⌘A on an English keyboard) they did nothing.
    // The page does them itself; the clipboard goes through C++ ("clipboardSet" / "clipboardGet").
    // edit commands go to the window in front: a pop-out panel has text fields too
    auto* target = view.get();
    if (info.commandID == cmdCut || info.commandID == cmdCopy || info.commandID == cmdPaste
        || info.commandID == cmdSelectAll || info.commandID == cmdUndo || info.commandID == cmdRedo)
        for (auto& [key, w] : panelWindows)
            if (w->isActiveWindow())
                if (auto* b = dynamic_cast<WebBrowserComponent*> (w->getContentComponent())) target = b;
    target->emitEventIfBrowserIsVisible ("menu", obj ({ { "cmd", String (c->js) } }));
    return true;
}

//==============================================================================
// VM: start / stop
//==============================================================================
void MainComponent::startVm (int sr)
{
    auto home = File::getSpecialLocation (File::userHomeDirectory).getFullPathName().toStdString();
    if (! engine.init (sr, kChannels, kChannels, home))
        engine.appendConsole ("[chudio] ChucK VM failed to start\n");
    else
        engine.appendConsole (("[chudio] VM started (" + String (sr) + " Hz)\n").toRawUTF8());
}

void MainComponent::setVmRunning (bool on)
{
    vmWanted = on;
    if (on && ! engine.isInit())
    {
        auto* d = deviceManager.getCurrentAudioDevice();
        startVm (d ? (int) d->getCurrentSampleRate() : 44100);
    }
    else if (! on && engine.isInit())
    {
        if (engine.mainThreadHookRunning())
        {
            // ChuGL's loop holds the VM and cannot restart within the same process
            vmWanted = true;
            engine.removeAll();
            engine.appendConsole ("[chudio] ChuGL is running: all shreds stopped, but the VM restarts only when you restart Chudio\n");
            sendAudioInfo();
            return;
        }
        engine.shutdown();
        engine.appendConsole ("[chudio] VM stopped\n");
    }
    sendAudioInfo();
    broadcast ("shreds", obj ({ { "list", Array<var>() }, { "now", engine.vmSeconds() } }));
    refreshMenus();
}

void MainComponent::sendExamples()
{
    Array<var> list;
    for (auto& f : examplesDir().findChildFiles (File::findFiles, false, "*.ck"))
        list.add (obj ({ { "name", f.getFileName() }, { "path", f.getFullPathName() } }));
    broadcast ("examples", obj ({ { "list", list } }));
}

void MainComponent::sendAudioInfo()
{
    auto* d = deviceManager.getCurrentAudioDevice();
    broadcast ("audio", obj ({ { "device", d ? d->getName() : tr ("audio.none") },
                               { "sampleRate", d ? d->getCurrentSampleRate() : 0.0 },
                               { "bufferSize", d ? d->getCurrentBufferSizeSamples() : 0 },
                               { "running", engine.isInit() },
                               { "vmRate", engine.isInit() ? engine.sampleRate() : 0 } }));
}

//==============================================================================
// Audio
//==============================================================================
void MainComponent::audioDeviceAboutToStart (AudioIODevice* device)
{
    int sr = (int) device->getCurrentSampleRate();
    int bs = device->getCurrentBufferSizeSamples();
    inBuf.assign ((size_t) bs * kChannels * 2, 0.f);
    outBuf.assign ((size_t) bs * kChannels * 2, 0.f);

    // (called on the message thread by the AudioDeviceManager)
    if (! engine.isInit())
    {
        if (vmWanted) startVm (sr);
    }
    else if (sr != engine.sampleRate())
    {
        engine.appendConsole (("[chudio] warning: device rate " + String (sr) + " Hz, VM runs at "
                               + String (engine.sampleRate()) + " Hz. Stop and start the VM to change it.\n").toRawUTF8());
    }
    MessageManager::callAsync ([this] { sendAudioInfo(); });
}

void MainComponent::audioDeviceStopped() {}

void MainComponent::audioDeviceIOCallbackWithContext (const float* const* in, int numIn,
                                                      float* const* out, int numOut, int numSamples,
                                                      const AudioIODeviceCallbackContext&)
{
    if ((size_t) numSamples * kChannels > outBuf.size())
    {
        for (int c = 0; c < numOut; ++c) if (out[c]) FloatVectorOperations::clear (out[c], numSamples);
        return;
    }
    // planar -> interleaved
    for (int i = 0; i < numSamples; ++i)
        for (int c = 0; c < kChannels; ++c)
            inBuf[(size_t) (i * kChannels + c)] = (c < numIn && in[c]) ? in[c][i] : 0.f;

    engine.process (inBuf.data(), outBuf.data(), numSamples);

    for (int c = 0; c < numOut; ++c)
    {
        if (! out[c]) continue;
        int src = std::min (c, kChannels - 1);
        for (int i = 0; i < numSamples; ++i) out[c][i] = outBuf[(size_t) (i * kChannels + src)];
    }
}

//==============================================================================
// ChuGL
//==============================================================================
void MainComponent::runChugl()
{
    chuglPending = false;
    if (chuglEnded || ! engine.hasMainThreadHook()) return;
   #if JUCE_MAC
    appDelegate = macAppDelegate();
    // while ChuGL's loop runs, updates (meters, oscilloscope, console) come from a macOS timer:
    // JUCE Timer messages get through there only ~1-2 times a second
    stopTimer();
    startMacRunLoopTimer (30.0, [] (void* self) { static_cast<MainComponent*> (self)->timerCallback(); }, this);
   #endif

    engine.runMainThreadHook();   // blocks until ChuGL's loop ends

   #if JUCE_MAC
    stopMacRunLoopTimer();
    startTimerHz (30);
    restoreMacAppDelegate (appDelegate);
   #endif
    // the loop cannot restart in the same process; ChuGL has already stopped all shreds
    chuglEnded = true;
    engine.appendConsole ("[chudio] ChuGL window closed\n");
    engine.requestStatus();

    if (quitAfterChugl) JUCEApplication::getInstance()->systemRequestedQuit();
}

void MainComponent::chuglWindowHidden (void* self)
{
    // the close button hides the window and stops the scripts that use ChuGL
    auto* mc = static_cast<MainComponent*> (self);
    int n = 0;
    for (auto& s : mc->engine.shreds())
        for (auto& path : mc->chuglPaths)
            if (mc->engine.remove (s.id, path)) { ++n; break; }
    mc->engine.clearChuglScene (true);   // the next script starts in a normal window
    mc->engine.appendConsole (("[chudio] ChuGL window hidden: " + String (n) + " ChuGL shred(s) stopped\n").toRawUTF8());
    mc->engine.requestStatus();
}

bool MainComponent::otherChuglRunning (const std::string& exceptPath)
{
    // is another ChuGL script running? (from the VM's last shred list)
    for (auto& s : engine.shreds())
        for (auto& path : chuglPaths)
            if (path != exceptPath && engine.ownsShred (s.id, path)) return true;
    return false;
}

void MainComponent::closeChugl()
{
    engine.closeChuglWindow();
    closeGlfwWindows();
}

bool MainComponent::readyToQuit()
{
    if (! engine.mainThreadHookRunning()) return true;
    quitAfterChugl = true;
    closeChugl();
    // if the script does not let the window close (GWindow.closeable(false)), we force it
    Timer::callAfterDelay (2000, [sp = SafePointer<MainComponent> (this)]
    {
        if (sp && sp->engine.mainThreadHookRunning())
        {
            sp->deviceManager.closeAudioDevice();
            std::_Exit (0);
        }
    });
    return false;
}

//==============================================================================
// UI update (30 times a second)
//==============================================================================
void MainComponent::timerCallback()
{
    ++ticks;

    // ChuGL: a script called GG.nextFrame() and is waiting for the render loop
    if (! chuglPending && ! chuglEnded && ! engine.mainThreadHookRunning() && engine.hasMainThreadHook())
    {
        chuglPending = true;
        engine.startChuglKeeper();
        MessageManager::callAsync ([sp = SafePointer<MainComponent> (this)] { if (sp) sp->runChugl(); });
    }
    if (engine.mainThreadHookRunning())
    {
       #if JUCE_MAC
        restoreMacAppDelegate (appDelegate);
       #endif
        hookGlfwWindows (&MainComponent::chuglWindowHidden, this);
        setGlfwLeaveFullscreen ([] (void* self) { static_cast<MainComponent*> (self)->engine.chuglWindowed(); }, this);
    }

    auto text = engine.drainConsole();
    if (! text.empty()) broadcast ("console", obj ({ { "text", String::fromUTF8 (text.c_str()) } }));

    if (ticks % 8 == 0) engine.requestStatus();
    if (ticks % 8 == 4)
    {
        Array<var> list;
        for (auto& s : engine.shreds())
            list.add (obj ({ { "id", (int64) s.id }, { "name", String (s.name) }, { "seconds", s.seconds } }));
        broadcast ("shreds", obj ({ { "list", list }, { "now", engine.vmSeconds() } }));
    }

    // globals (int, float, Event, int[], float[]) -> controls. We ask for values 15 times a second,
    // so that changes made by the code itself show too.
    if (ticks % 2 == 0)
    {
        engine.requestGlobals();
        Array<var> list;
        for (auto& g : engine.globals())
        {
            if (g.isArray() && g.hasValue)
            {
                Array<var> values;
                for (double v : g.values) values.add (v);
                list.add (obj ({ { "name", String (g.name) }, { "type", String (g.type) },
                                 { "value", values }, { "size", g.value } }));
            }
            else if ((g.hasValue && ! g.isArray() && g.type != "@array") || g.type == "Event")
                list.add (obj ({ { "name", String (g.name) }, { "type", String (g.type) }, { "value", g.value } }));
        }
        broadcast ("globals", obj ({ { "list", list } }));
    }

    // oscilloscope and meters
    float buf[512];
    engine.readScope (buf, 512);
    Array<var> samples;
    samples.ensureStorageAllocated (512);
    for (float s : buf) samples.add (std::round (s * 1000.f) / 1000.f);
    float l, r;
    engine.readPeaks (l, r);
    broadcast ("scope", obj ({ { "samples", samples }, { "l", l }, { "r", r } }));

   #if JUCE_MAC
    // inside ChuGL's loop, UI changes do not reach the screen on their own
    if (engine.mainThreadHookRunning()) flushMacDisplay();
   #endif
}
