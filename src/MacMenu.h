// macOS helpers (Objective-C++).
#pragma once

#include <string>
#include <vector>

// App appearance: 0 = follow the system, 1 = light, 2 = dark.
// Changes the title bars, the dialogs and the WebViews' prefers-color-scheme.
void setMacAppearance (int mode);

// Sends an edit command (e.g. "copy:") to the element that has focus (the WebView).
// This way the menu's Cut/Copy/Paste work in the editor and in text fields.

// The paths of the files in the last drag and drop (a web page does not learn them).
std::vector<std::string> macDroppedFiles();

// ChuGL: GLFW installs its own NSApp delegate when it opens the window.
// We keep JUCE's delegate and restore it (otherwise Quit does not work properly).
void* macAppDelegate();
void restoreMacAppDelegate (void* delegate);

// ChuGL opens a window only once per process (once closed, it never reopens).
// So its window's close button only hides it and calls onHide.
// Esc in the window does the same (also in fullscreen, where there is no close button).
void hookGlfwWindows (void (*onHide) (void*), void* context);
// Is any GLFW window in fullscreen (GWindow.fullscreen())?
bool glfwWindowFullscreen();
// In fullscreen: Esc or a click on another window (which GLFW would otherwise minimize it for)
// call onLeave, which turns it into a normal window.
void setGlfwLeaveFullscreen (void (*onLeave) (void*), void* context);
// Takes GLFW windows out of macOS fullscreen (green button); the script keeps running.
void leaveNativeFullscreen();
void showGlfwWindows();
// Really closes the GLFW windows (for Quit). Returns how many it found.
int closeGlfwWindows();

// ChuGL's loop never lets the run loop "wait", so Core Animation does not
// push the other windows' changes (WebView) to the screen. We call this while it runs.
void flushMacDisplay();

// Inside ChuGL's loop, JUCE messages (and so its Timer) rarely get through.
// A macOS run loop timer (in all modes) fires normally there too.
void startMacRunLoopTimer (double hz, void (*callback) (void*), void* context);
void stopMacRunLoopTimer();

// ⌘ shortcuts by physical key (the same key on an English or a Greek keyboard), before the
// window, the WebView or the menu see them. handler(keyCode, mods) returns true if it used the key.
// mods: 1 = command, 2 = shift, 4 = option, 8 = control
void installMacShortcutMonitor (bool (*handler) (int keyCode, int mods, void* context), void* context);
