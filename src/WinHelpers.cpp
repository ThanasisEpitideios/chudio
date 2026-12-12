// Windows helpers: the GLFW (ChuGL) windows.
//
// ChuGL opens a window only once per process. So its window's WM_CLOSE
// just hides it (and calls onHide). closeGlfwWindows() really closes it (Quit).
#include <windows.h>

namespace
{
    const char* kOldProc = "ckstudio.oldproc";
    void (*g_onHide) (void*) = nullptr;
    void* g_context = nullptr;
    bool g_reallyClose = false;
    void (*g_onLeave) (void*) = nullptr;
    void* g_leaveContext = nullptr;

    bool isGlfwWindow (HWND w)
    {
        char cls[64] = {};
        GetClassNameA (w, cls, sizeof (cls));
        return lstrcmpA (cls, "GLFW30") == 0;
    }

    bool isFullscreen (HWND w)
    {
        if (! IsWindowVisible (w) || (GetWindowLongA (w, GWL_STYLE) & WS_CAPTION) != 0) return false;
        MONITORINFO mi { sizeof (mi) };
        RECT r;
        GetWindowRect (w, &r);
        return GetMonitorInfoA (MonitorFromWindow (w, MONITOR_DEFAULTTONEAREST), &mi) && EqualRect (&r, &mi.rcMonitor);
    }

    LRESULT CALLBACK glfwProc (HWND w, UINT msg, WPARAM wp, LPARAM lp)
    {
        auto old = reinterpret_cast<WNDPROC> (GetPropA (w, kOldProc));
        // fullscreen: Esc or losing focus (GLFW would minimize it) → normal window
        if (! g_reallyClose && g_onLeave && isFullscreen (w)
            && ((msg == WM_KEYDOWN && wp == VK_ESCAPE) || msg == WM_KILLFOCUS))
        {
            g_onLeave (g_leaveContext);
            return 0;
        }
        // close or Esc: hide (also in fullscreen, where there is no close button)
        if (! g_reallyClose && (msg == WM_CLOSE || (msg == WM_KEYDOWN && wp == VK_ESCAPE)))
        {
            ShowWindow (w, SW_HIDE);
            if (g_onHide) g_onHide (g_context);
            return 0;
        }
        return CallWindowProcA (old, w, msg, wp, lp);
    }

    BOOL CALLBACK hookOne (HWND w, LPARAM)
    {
        if (isGlfwWindow (w) && GetPropA (w, kOldProc) == nullptr)
        {
            auto old = SetWindowLongPtrA (w, GWLP_WNDPROC, reinterpret_cast<LONG_PTR> (glfwProc));
            SetPropA (w, kOldProc, reinterpret_cast<HANDLE> (old));
        }
        return TRUE;
    }

    BOOL CALLBACK showOne (HWND w, LPARAM)
    {
        if (isGlfwWindow (w) && ! IsWindowVisible (w))
        {
            ShowWindow (w, SW_SHOW);
            SetForegroundWindow (w);
        }
        return TRUE;
    }

    BOOL CALLBACK closeOne (HWND w, LPARAM count)
    {
        if (isGlfwWindow (w))
        {
            PostMessageA (w, WM_CLOSE, 0, 0);
            ++*reinterpret_cast<int*> (count);
        }
        return TRUE;
    }
}

void hookGlfwWindows (void (*onHide) (void*), void* context)
{
    g_onHide = onHide;
    g_context = context;
    EnumThreadWindows (GetCurrentThreadId(), hookOne, 0);
}

void setGlfwLeaveFullscreen (void (*onLeave) (void*), void* context)
{
    g_onLeave = onLeave;
    g_leaveContext = context;
}

bool glfwWindowFullscreen()
{
    struct Find { static BOOL CALLBACK one (HWND w, LPARAM found)
    {
        if (isGlfwWindow (w) && isFullscreen (w))
            *reinterpret_cast<bool*> (found) = true;
        return TRUE;
    } };
    bool found = false;
    EnumThreadWindows (GetCurrentThreadId(), Find::one, reinterpret_cast<LPARAM> (&found));
    return found;
}

void showGlfwWindows()
{
    EnumThreadWindows (GetCurrentThreadId(), showOne, 0);
}

int closeGlfwWindows()
{
    g_reallyClose = true;
    int n = 0;
    EnumThreadWindows (GetCurrentThreadId(), closeOne, reinterpret_cast<LPARAM> (&n));
    return n;
}
