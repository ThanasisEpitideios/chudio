#include <juce_gui_extra/juce_gui_extra.h>

#include "MainComponent.h"

class ChucKStudioApp : public juce::JUCEApplication
{
public:
    const juce::String getApplicationName() override { return JUCE_APPLICATION_NAME_STRING; }
    const juce::String getApplicationVersion() override { return JUCE_APPLICATION_VERSION_STRING; }
    bool moreThanOneInstanceAllowed() override { return true; }

    void initialise (const juce::String&) override
    {
        window = std::make_unique<MainWindow> (getApplicationName());
    }

    void shutdown() override { window = nullptr; }

    void systemRequestedQuit() override
    {
        // an open ChuGL window closes first; then MainComponent calls quit again
        if (window != nullptr)
            if (auto* mc = dynamic_cast<MainComponent*> (window->getContentComponent()))
                if (! mc->readyToQuit()) return;
        quit();
    }

private:
    class MainWindow : public juce::DocumentWindow
    {
    public:
        explicit MainWindow (const juce::String& name)
            : DocumentWindow (name,
                              juce::Colour (0xff1e1e1e),
                              DocumentWindow::allButtons)
        {
            setUsingNativeTitleBar (true);
            auto* content = new MainComponent();
            setContentOwned (content, true);
           #if ! JUCE_MAC
            setMenuBar (content);   // on the Mac the menu is in the system menu bar
           #endif
            setResizable (true, true);
            setResizeLimits (720, 480, 10000, 10000);
            centreWithSize (1280, 800);
            setVisible (true);
        }

        ~MainWindow() override
        {
           #if ! JUCE_MAC
            setMenuBar (nullptr);
           #endif
        }

        void closeButtonPressed() override
        {
            juce::JUCEApplication::getInstance()->systemRequestedQuit();
        }
    };

    std::unique_ptr<MainWindow> window;
};

START_JUCE_APPLICATION (ChucKStudioApp)
