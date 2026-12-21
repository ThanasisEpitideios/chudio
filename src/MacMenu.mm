#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>
#import <QuartzCore/QuartzCore.h>
#include "MacMenu.h"

void setMacAppearance (int mode)
{
    NSAppearance* a = nil;
    if (mode == 1) a = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
    if (mode == 2) a = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    [NSApp setAppearance:a];
}

std::vector<std::string> macDroppedFiles()
{
    std::vector<std::string> paths;
    NSPasteboard* board = [NSPasteboard pasteboardWithName:NSPasteboardNameDrag];
    NSArray* urls = [board readObjectsForClasses:@[[NSURL class]]
                                         options:@{ NSPasteboardURLReadingFileURLsOnlyKey: @YES }];
    for (NSURL* url in urls)
        if (const char* path = [[url path] UTF8String]) paths.push_back (path);
    return paths;
}

void* macAppDelegate()
{
    return (__bridge void*) [NSApp delegate];
}

void restoreMacAppDelegate (void* delegate)
{
    id<NSApplicationDelegate> d = (__bridge id<NSApplicationDelegate>) delegate;
    if (d != nil && [NSApp delegate] != d) [NSApp setDelegate:d];
}

static bool isGlfwWindow (NSWindow* w)
{
    return [NSStringFromClass ([w class]) isEqualToString:@"GLFWWindow"];
}

// We replace windowShouldClose: of GLFW's delegate: it catches every way of closing
// (button, ⌘W, accessibility). The original is called only from closeGlfwWindows().
static void (*g_onHide) (void*) = nullptr;
static void* g_context = nullptr;
static bool g_reallyClose = false;
static IMP g_origShouldClose = nullptr;
static IMP g_origResignKey = nullptr;
static void (*g_onLeave) (void*) = nullptr;
static void* g_leaveContext = nullptr;

static bool isFullscreenGlfw (NSWindow* w)
{
    // GLFW puts a fullscreen window above the menu bar
    return w != nil && isGlfwWindow (w) && [w level] > NSNormalWindowLevel;
}

static void ckWindowDidResignKey (id self, SEL cmd, NSNotification* n)
{
    // GLFW minimizes a fullscreen window when it loses focus: we make it a normal window instead
    if (g_onLeave && isFullscreenGlfw ([n object]) && ! g_reallyClose)
    {
        g_onLeave (g_leaveContext);
        return;
    }
    if (g_origResignKey) ((void (*) (id, SEL, NSNotification*)) g_origResignKey) (self, cmd, n);
}

void setGlfwLeaveFullscreen (void (*onLeave) (void*), void* context)
{
    g_onLeave = onLeave;
    g_leaveContext = context;
    if (g_origResignKey != nullptr) return;
    Class c = NSClassFromString (@"GLFWWindowDelegate");
    Method m = c ? class_getInstanceMethod (c, @selector (windowDidResignKey:)) : nullptr;
    if (m) g_origResignKey = method_setImplementation (m, (IMP) ckWindowDidResignKey);
}

// macOS fullscreen (green button): the window has its own Space
static bool isNativeFullscreen (NSWindow* w)
{
    return w != nil && ([w styleMask] & NSWindowStyleMaskFullScreen) != 0;
}

// Hides the window; if it is in macOS fullscreen, it leaves fullscreen first
// (otherwise a black Space is left with no window to get out of it)
static void hideGlfwWindow (NSWindow* w)
{
    if (isNativeFullscreen (w))
    {
        __block id observer = nil;
        observer = [[NSNotificationCenter defaultCenter] addObserverForName:NSWindowDidExitFullScreenNotification
                                                                     object:w queue:nil usingBlock:^(NSNotification*)
        {
            [[NSNotificationCenter defaultCenter] removeObserver:observer];
            [w orderOut:nil];
        }];
        [w toggleFullScreen:nil];
    }
    else
    {
        [w orderOut:nil];
    }
}

static BOOL ckWindowShouldClose (id self, SEL cmd, id sender)
{
    if (g_reallyClose && g_origShouldClose)
        return ((BOOL (*) (id, SEL, id)) g_origShouldClose) (self, cmd, sender);
    hideGlfwWindow ((NSWindow*) sender);
    if (g_onHide) g_onHide (g_context);
    return NO;
}

void hookGlfwWindows (void (*onHide) (void*), void* context)
{
    g_onHide = onHide;
    g_context = context;

    static id escMonitor = nil;
    if (escMonitor == nil)
        escMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent* (NSEvent* e)
        {
            NSWindow* w = [NSApp keyWindow];
            if ([e keyCode] == 53 && w != nil && isGlfwWindow (w) && ! g_reallyClose)   // 53 = Esc
            {
                // fullscreen → normal window; normal window → hidden (like the close button)
                if (g_onLeave && isFullscreenGlfw (w)) { g_onLeave (g_leaveContext); return nil; }
                // macOS fullscreen → normal window (the script keeps running)
                if (isNativeFullscreen (w)) { [w toggleFullScreen:nil]; return nil; }
                hideGlfwWindow (w);
                if (g_onHide) g_onHide (g_context);
                return nil;
            }
            return e;
        }];

    if (g_origShouldClose != nullptr) return;
    Class c = NSClassFromString (@"GLFWWindowDelegate");
    Method m = c ? class_getInstanceMethod (c, @selector (windowShouldClose:)) : nullptr;
    if (m) g_origShouldClose = method_setImplementation (m, (IMP) ckWindowShouldClose);
}

bool glfwWindowFullscreen()
{
    for (NSWindow* w in [NSApp windows])
        if (isFullscreenGlfw (w))
            return true;
    return false;
}

void leaveNativeFullscreen()
{
    for (NSWindow* w in [NSApp windows])
        if (isGlfwWindow (w) && isNativeFullscreen (w))
            [w toggleFullScreen:nil];
}

void showGlfwWindows()
{
    for (NSWindow* w in [NSApp windows])
        if (isGlfwWindow (w) && ! [w isVisible])
            [w makeKeyAndOrderFront:nil];
}

int closeGlfwWindows()
{
    // GLFW's delegate records that the user asked to close; ChuGL's loop ends
    g_reallyClose = true;
    int n = 0;
    for (NSWindow* w in [NSApp windows])
        if (isGlfwWindow (w))
        {
            id d = [w delegate];
            if ([d respondsToSelector:@selector (windowShouldClose:)]) [d windowShouldClose:w];
            ++n;
        }
    return n;
}

void flushMacDisplay()
{
    // run the run loop briefly (with waiting): that is where AppKit/WebKit push changes to the screen
    static bool inside = false;
    if (inside) return;
    inside = true;
    [[NSRunLoop currentRunLoop] runMode:NSDefaultRunLoopMode beforeDate:[NSDate dateWithTimeIntervalSinceNow:0.002]];
    [CATransaction flush];
    inside = false;
}

static CFRunLoopTimerRef g_rlTimer = nullptr;

void startMacRunLoopTimer (double hz, void (*callback) (void*), void* context)
{
    stopMacRunLoopTimer();
    const double interval = 1.0 / hz;
    g_rlTimer = CFRunLoopTimerCreateWithHandler (kCFAllocatorDefault, CFAbsoluteTimeGetCurrent() + interval,
                                                 interval, 0, 0, ^(CFRunLoopTimerRef) { callback (context); });
    CFRunLoopAddTimer (CFRunLoopGetMain(), g_rlTimer, kCFRunLoopCommonModes);
}

void stopMacRunLoopTimer()
{
    if (g_rlTimer == nullptr) return;
    CFRunLoopTimerInvalidate (g_rlTimer);
    CFRelease (g_rlTimer);
    g_rlTimer = nullptr;
}

void installMacShortcutMonitor (bool (*handler) (int, int, void*), void* context)
{
    static id monitor = nil;
    if (monitor != nil) return;
    monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent* (NSEvent* e)
    {
        NSEventModifierFlags f = [e modifierFlags];
        if ((f & NSEventModifierFlagCommand) == 0) return e;
        int mods = 1 | ((f & NSEventModifierFlagShift) ? 2 : 0) | ((f & NSEventModifierFlagOption) ? 4 : 0)
                     | ((f & NSEventModifierFlagControl) ? 8 : 0);
        return handler ((int) [e keyCode], mods, context) ? nil : e;
    }];
}
