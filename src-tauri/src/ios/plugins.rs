//! Desktop-only Tauri plugins, as no-op modules of the same name. Each real plugin's crate is
//! `#![cfg(not(any(target_os = "android", target_os = "ios")))]`, so on iOS it would be empty and
//! lib.rs's builder chain would not compile. lib.rs brings these into scope under the crates' own
//! names, on iOS only, so the chain and the in-function `use` lines stay as they are.

/// One instance is all iOS ever runs.
pub mod tauri_plugin_single_instance {
    use tauri::plugin::TauriPlugin;
    use tauri::{AppHandle, Runtime};

    pub fn init<R: Runtime, F: Fn(&AppHandle<R>, Vec<String>, String) + Send + Sync + 'static>(
        _f: F,
    ) -> TauriPlugin<R> {
        tauri::plugin::Builder::new("fof-ios-single-instance").build()
    }
}

/// No login items on iOS.
pub mod tauri_plugin_autostart {
    use tauri::plugin::TauriPlugin;
    use tauri::{Manager, Runtime};

    #[allow(dead_code)]
    pub enum MacosLauncher {
        LaunchAgent,
        AppleScript,
    }

    pub fn init<R: Runtime>(_launcher: MacosLauncher, _args: Option<Vec<&'static str>>) -> TauriPlugin<R> {
        tauri::plugin::Builder::new("fof-ios-autostart").build()
    }

    #[derive(Debug)]
    pub struct Error;

    impl std::fmt::Display for Error {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("launching at login isn't available on iPhone")
        }
    }

    pub struct AutoLaunchManager;

    impl AutoLaunchManager {
        pub fn enable(&self) -> Result<(), Error> {
            Err(Error)
        }
        pub fn disable(&self) -> Result<(), Error> {
            Ok(())
        }
        pub fn is_enabled(&self) -> Result<bool, Error> {
            Ok(false)
        }
    }

    pub trait ManagerExt<R: Runtime> {
        fn autolaunch(&self) -> AutoLaunchManager;
    }

    impl<R: Runtime, T: Manager<R>> ManagerExt<R> for T {
        fn autolaunch(&self) -> AutoLaunchManager {
            AutoLaunchManager
        }
    }
}

/// The one window is always full screen.
pub mod tauri_plugin_window_state {
    use tauri::plugin::TauriPlugin;
    use tauri::Runtime;

    #[derive(Clone, Copy)]
    pub struct StateFlags(u32);

    #[allow(dead_code)]
    impl StateFlags {
        pub const SIZE: Self = Self(1);
        pub const POSITION: Self = Self(1 << 1);
        pub const MAXIMIZED: Self = Self(1 << 2);
        pub const VISIBLE: Self = Self(1 << 3);
        pub const DECORATIONS: Self = Self(1 << 4);
        pub const FULLSCREEN: Self = Self(1 << 5);
    }

    impl std::ops::BitOr for StateFlags {
        type Output = Self;
        fn bitor(self, rhs: Self) -> Self {
            Self(self.0 | rhs.0)
        }
    }

    #[derive(Default)]
    pub struct Builder;

    impl Builder {
        pub fn new() -> Self {
            Self
        }
        pub fn with_state_flags(self, _flags: StateFlags) -> Self {
            self
        }
        pub fn with_filter<F: Fn(&str) -> bool + Send + Sync + 'static>(self, _f: F) -> Self {
            self
        }
        /// Also where the page learns it runs on iPhone (`window.__FOF_PLATFORM__`), before any
        /// of its own scripts: this plugin is the one lib.rs always registers.
        pub fn build<R: Runtime>(self) -> TauriPlugin<R> {
            tauri::plugin::Builder::new("fof-ios-window-state")
                .js_init_script("window.__FOF_PLATFORM__ = \"ios\";".to_string())
                .build()
        }
    }
}

/// No global keyboard shortcuts on iOS; see ios/hotkeys.rs.
pub mod tauri_plugin_global_shortcut {
    use std::marker::PhantomData;

    use tauri::plugin::TauriPlugin;
    use tauri::{AppHandle, Runtime};

    #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
    pub struct Shortcut;

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    #[allow(dead_code)]
    pub enum ShortcutState {
        Pressed,
        Released,
    }

    pub struct ShortcutEvent {
        state: ShortcutState,
    }

    impl ShortcutEvent {
        pub fn state(&self) -> ShortcutState {
            self.state
        }
    }

    pub struct Builder<R: Runtime> {
        _r: PhantomData<R>,
    }

    impl<R: Runtime> Builder<R> {
        pub fn new() -> Self {
            Self { _r: PhantomData }
        }
        pub fn with_handler<F: Fn(&AppHandle<R>, &Shortcut, ShortcutEvent) + Send + Sync + 'static>(
            self,
            _f: F,
        ) -> Self {
            self
        }
        pub fn build(self) -> TauriPlugin<R> {
            tauri::plugin::Builder::new("fof-ios-global-shortcut").build()
        }
    }
}
