#ifndef RUNNER_WEB_WINDOW_H_
#define RUNNER_WEB_WINDOW_H_

#include <WebView2.h>
#include <wrl.h>

#include "win32_window.h"

class WebWindow : public Win32Window {
 protected:
  bool OnCreate() override;
  void OnDestroy() override;
  LRESULT MessageHandler(HWND window, UINT message, WPARAM wparam,
                         LPARAM lparam) noexcept override;

 private:
  HRESULT StartWebView();
  HRESULT ConnectWebView(ICoreWebView2Controller* controller);
  void ShowStartupError(HRESULT error);

  Microsoft::WRL::ComPtr<ICoreWebView2Controller> controller_;
  Microsoft::WRL::ComPtr<ICoreWebView2> web_view_;
};

#endif  // RUNNER_WEB_WINDOW_H_
