//! The handful of window calls Tauri compiles for desktop only. On iOS there is one full-screen
//! window, so each of these has nothing to do; giving them to `WebviewWindow` and its builder here
//! keeps the shared call sites (lib.rs, commands.rs, fof.rs, session.rs, webview.rs) unchanged.
//! Those files import this with a `#[cfg(target_os = "ios")]` `use`, which desktop never sees.

use tauri::{Manager, Runtime, WebviewWindow, WebviewWindowBuilder};

pub trait MobileWindowExt {
    fn center(&self) -> tauri::Result<()>;
    fn maximize(&self) -> tauri::Result<()>;
    fn unmaximize(&self) -> tauri::Result<()>;
    fn minimize(&self) -> tauri::Result<()>;
    fn unminimize(&self) -> tauri::Result<()>;
    fn set_decorations(&self, decorations: bool) -> tauri::Result<()>;
    fn set_always_on_top(&self, on: bool) -> tauri::Result<()>;
    fn set_skip_taskbar(&self, skip: bool) -> tauri::Result<()>;
    fn set_fullscreen(&self, on: bool) -> tauri::Result<()>;
}

impl<R: Runtime> MobileWindowExt for WebviewWindow<R> {
    fn center(&self) -> tauri::Result<()> {
        Ok(())
    }
    fn maximize(&self) -> tauri::Result<()> {
        Ok(())
    }
    fn unmaximize(&self) -> tauri::Result<()> {
        Ok(())
    }
    fn minimize(&self) -> tauri::Result<()> {
        Ok(())
    }
    fn unminimize(&self) -> tauri::Result<()> {
        Ok(())
    }
    fn set_decorations(&self, _decorations: bool) -> tauri::Result<()> {
        Ok(())
    }
    fn set_always_on_top(&self, _on: bool) -> tauri::Result<()> {
        Ok(())
    }
    fn set_skip_taskbar(&self, _skip: bool) -> tauri::Result<()> {
        Ok(())
    }
    /// Already full screen, always.
    fn set_fullscreen(&self, _on: bool) -> tauri::Result<()> {
        Ok(())
    }
}

pub trait MobileBuilderExt: Sized {
    fn skip_taskbar(self, _skip: bool) -> Self {
        self
    }
    fn decorations(self, _decorations: bool) -> Self {
        self
    }
    fn focused(self, _focused: bool) -> Self {
        self
    }
    fn always_on_top(self, _on: bool) -> Self {
        self
    }
    fn shadow(self, _on: bool) -> Self {
        self
    }
}

impl<'a, R: Runtime, M: Manager<R>> MobileBuilderExt for WebviewWindowBuilder<'a, R, M> {}

/// The file dialog's parent window is a desktop notion; on iOS the picker is presented over the
/// app's only screen.
pub trait MobileDialogExt: Sized {
    fn set_parent<W>(self, _parent: &W) -> Self {
        self
    }
}

impl<R: Runtime> MobileDialogExt for tauri_plugin_dialog::FileDialogBuilder<R> {}
