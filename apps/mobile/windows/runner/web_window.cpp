#include "web_window.h"

#include <appmodel.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <urlmon.h>

namespace {

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

constexpr wchar_t kHost[] = L"agrocic-three.vercel.app";
constexpr wchar_t kLoginUrl[] =
    L"https://agrocic-three.vercel.app/auth/ingresar";
constexpr wchar_t kRuntimeUrl[] =
    L"https://developer.microsoft.com/microsoft-edge/webview2/#download";
constexpr UINT kStartupError = WM_APP + 1;
constexpr wchar_t kConnectionPage[] =
    L"<html lang='es'><meta charset='utf-8'><title>AgroCIC</title>"
    L"<style>body{margin:0;min-height:100vh;display:grid;place-items:center;"
    L"background:#f7f6ef;color:#103326;font:16px system-ui}"
    L"main{text-align:center;padding:24px}a{display:inline-block;"
    L"background:#103e2d;color:white;border-radius:10px;padding:12px 24px;"
    L"text-decoration:none}</style><main><h1>AgroCIC</h1>"
    L"<p>No pudimos conectar con AgroCIC. Comprueba tu conexi&oacute;n.</p>"
    L"<a href='https://agrocic-three.vercel.app/auth/ingresar'>Reintentar</a>"
    L"</main></html>";

struct NavigationAddress {
  bool internal = false;
  bool browser = false;
};

NavigationAddress ClassifyAddress(const wchar_t* url) {
  if (!url || !*url) {
    return {};
  }
  ComPtr<IUri> parsed;
  if (FAILED(CreateUri(url, Uri_CREATE_NO_DECODE_EXTRA_INFO, 0, &parsed))) {
    return {};
  }
  DWORD scheme = 0;
  parsed->GetScheme(&scheme);
  if (scheme == URL_SCHEME_MAILTO) {
    return {false, true};
  }
  if (scheme != URL_SCHEME_HTTPS) {
    return {};
  }
  BSTR host = nullptr;
  DWORD port = 0;
  const HRESULT port_result = parsed->GetPort(&port);
  const bool internal =
      parsed->GetHost(&host) == S_OK && host != nullptr &&
      _wcsicmp(host, kHost) == 0 &&
      (port_result == S_FALSE || (port_result == S_OK && port == 443));
  SysFreeString(host);
  return {internal, true};
}

void OpenExternal(const wchar_t* url) {
  ShellExecuteW(nullptr, L"open", url, nullptr, nullptr, SW_SHOWNORMAL);
}

std::wstring BrowserDataPath() {
  PWSTR local_path = nullptr;
  if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_CREATE,
                                  nullptr, &local_path))) {
    return {};
  }
  std::wstring path(local_path);
  CoTaskMemFree(local_path);
  return path + L"\\AgroCIC\\WebView2";
}

std::wstring DesktopMetadata() {
  UINT32 package_length = 0;
  const bool store_managed =
      GetCurrentPackageFullName(&package_length, nullptr) ==
      ERROR_INSUFFICIENT_BUFFER;
  return L"if(window===window.top && location.origin==='https://" +
         std::wstring(kHost) +
         L"'){Object.defineProperty(window,'agrocicWindows',{value:"
         L"Object.freeze({build:" +
         std::to_wstring(FLUTTER_VERSION_BUILD) + L",store:" +
         (store_managed ? L"true" : L"false") + L"})});}";
}

}  // namespace

bool WebWindow::OnCreate() {
  if (!Win32Window::OnCreate()) {
    return false;
  }
  const HRESULT result = StartWebView();
  if (FAILED(result)) {
    ShowStartupError(result);
  }
  return true;
}

HRESULT WebWindow::StartWebView() {
  const std::wstring data_path = BrowserDataPath();
  if (data_path.empty()) {
    return E_FAIL;
  }
  return CreateCoreWebView2EnvironmentWithOptions(
      nullptr, data_path.c_str(), nullptr,
      Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
          [this](HRESULT result, ICoreWebView2Environment* environment) {
            if (!GetHandle()) {
              return S_OK;
            }
            if (SUCCEEDED(result) && environment) {
              result = environment->CreateCoreWebView2Controller(
                  GetHandle(),
                  Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                      [this](HRESULT controller_result,
                             ICoreWebView2Controller* controller) {
                        if (GetHandle()) {
                          if (SUCCEEDED(controller_result) && controller) {
                            controller_result = ConnectWebView(controller);
                          }
                          if (FAILED(controller_result) || !controller) {
                            ShowStartupError(controller_result);
                          }
                        }
                        return S_OK;
                      }).Get());
            }
            if (FAILED(result) || !environment) {
              ShowStartupError(result);
            }
            return S_OK;
          }).Get());
}

HRESULT WebWindow::ConnectWebView(ICoreWebView2Controller* controller) {
  controller_ = controller;
  HRESULT result = controller_->get_CoreWebView2(web_view_.GetAddressOf());
  if (FAILED(result)) {
    return result;
  }
  ComPtr<ICoreWebView2Settings> settings;
  if (SUCCEEDED(web_view_->get_Settings(&settings))) {
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_IsWebMessageEnabled(FALSE);
  }
  ComPtr<ICoreWebView2Controller2> modern_controller;
  if (SUCCEEDED(controller_->QueryInterface(IID_PPV_ARGS(&modern_controller)))) {
    modern_controller->put_DefaultBackgroundColor({255, 247, 246, 239});
  }

  EventRegistrationToken navigation_token{};
  result = web_view_->add_NavigationStarting(
      Callback<ICoreWebView2NavigationStartingEventHandler>(
          [](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) {
            LPWSTR url = nullptr;
            args->get_Uri(&url);
            const auto address = ClassifyAddress(url);
            const bool generated_page = url && wcscmp(url, L"about:blank") == 0;
            if (!address.internal && !generated_page) {
              args->put_Cancel(TRUE);
              BOOL user_initiated = FALSE;
              args->get_IsUserInitiated(&user_initiated);
              if (address.browser && user_initiated) {
                OpenExternal(url);
              }
            }
            CoTaskMemFree(url);
            return S_OK;
          }).Get(), &navigation_token);
  if (FAILED(result)) {
    return result;
  }

  EventRegistrationToken popup_token{};
  result = web_view_->add_NewWindowRequested(
      Callback<ICoreWebView2NewWindowRequestedEventHandler>(
          [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) {
            args->put_Handled(TRUE);
            BOOL user_initiated = FALSE;
            args->get_IsUserInitiated(&user_initiated);
            LPWSTR url = nullptr;
            args->get_Uri(&url);
            if (user_initiated && ClassifyAddress(url).browser) {
              OpenExternal(url);
            }
            CoTaskMemFree(url);
            return S_OK;
          }).Get(), &popup_token);
  if (FAILED(result)) {
    return result;
  }

  EventRegistrationToken load_token{};
  web_view_->add_NavigationCompleted(
      Callback<ICoreWebView2NavigationCompletedEventHandler>(
          [](ICoreWebView2* sender, ICoreWebView2NavigationCompletedEventArgs* args) {
            BOOL success = FALSE;
            COREWEBVIEW2_WEB_ERROR_STATUS status;
            if (SUCCEEDED(args->get_IsSuccess(&success)) && !success &&
                SUCCEEDED(args->get_WebErrorStatus(&status)) &&
                status != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED) {
              sender->NavigateToString(kConnectionPage);
            }
            return S_OK;
          }).Get(), &load_token);
  controller_->put_Bounds(GetClientArea());

  return web_view_->AddScriptToExecuteOnDocumentCreated(
      DesktopMetadata().c_str(),
      Callback<ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler>(
          [this](HRESULT script_result, PCWSTR) {
            if (GetHandle() && web_view_) {
              const HRESULT result = SUCCEEDED(script_result)
                                         ? web_view_->Navigate(kLoginUrl)
                                         : script_result;
              if (FAILED(result)) {
                ShowStartupError(result);
              }
            }
            return S_OK;
          }).Get());
}

void WebWindow::OnDestroy() {
  if (controller_) {
    controller_->Close();
  }
  web_view_.Reset();
  controller_.Reset();
  Win32Window::OnDestroy();
}

void WebWindow::ShowStartupError(HRESULT error) {
  PostMessageW(GetHandle(), kStartupError, static_cast<WPARAM>(error), 0);
}

LRESULT WebWindow::MessageHandler(HWND window, UINT message, WPARAM wparam,
                                  LPARAM lparam) noexcept {
  switch (message) {
    case WM_SIZE:
      if (controller_) {
        controller_->put_Bounds(GetClientArea());
      }
      break;
    case WM_MOVE:
      if (controller_) {
        controller_->NotifyParentWindowPositionChanged();
      }
      break;
    case kStartupError:
      if (static_cast<HRESULT>(wparam) == HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND)) {
        if (MessageBoxW(window,
                        L"AgroCIC necesita Microsoft Edge WebView2. "
                        L"\u00bfQuieres abrir la descarga oficial?",
                        L"AgroCIC", MB_ICONINFORMATION | MB_YESNO) == IDYES) {
          OpenExternal(kRuntimeUrl);
        }
      } else {
        MessageBoxW(window,
                    L"No se pudo iniciar AgroCIC. Cierra la aplicaci\u00f3n "
                    L"y vuelve a abrirla.",
                    L"AgroCIC", MB_ICONERROR | MB_OK);
      }
      Destroy();
      return 0;
  }
  return Win32Window::MessageHandler(window, message, wparam, lparam);
}
