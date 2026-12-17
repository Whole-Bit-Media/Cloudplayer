use tauri::WebviewWindow;

pub fn init_taskbar_controls(window: &WebviewWindow) {
    imp::init_taskbar_controls(window);
}

pub fn update_taskbar_controls(
    window: &WebviewWindow,
    playing: bool,
    muted: bool,
    current_time: f64,
    duration: f64,
    title: &str,
    artist: &str,
) {
    imp::update_taskbar_controls(window, playing, muted, current_time, duration, title, artist);
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use tauri::WebviewWindow;

    pub fn init_taskbar_controls(_window: &WebviewWindow) {}

    pub fn update_taskbar_controls(
        _window: &WebviewWindow,
        _playing: bool,
        _muted: bool,
        _current_time: f64,
        _duration: f64,
        _title: &str,
        _artist: &str,
    ) {
    }
}

#[cfg(target_os = "windows")]
mod imp {
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::OnceLock;

    use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        DefSubclassProc, ITaskbarList3, RemoveWindowSubclass, SetWindowSubclass, TaskbarList,
        TBPF_NOPROGRESS, TBPF_NORMAL, TBPF_PAUSED, THBF_ENABLED, THB_FLAGS, THB_ICON, THB_TOOLTIP,
        THUMBBUTTON,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        RegisterWindowMessageW, HICON, WM_COMMAND, WM_NCDESTROY,
    };

    #[link(name = "user32")]
    extern "system" {
        fn CreateIconFromResourceEx(
            presbits: *const u8,
            dwressize: u32,
            ficon: i32,
            dwver: u32,
            cxdesired: i32,
            cydesired: i32,
            flags: u32,
        ) -> *mut c_void;
        fn ChangeWindowMessageFilterEx(
            hwnd: *mut c_void,
            message: u32,
            action: u32,
            pchangefilterstruct: *mut c_void,
        ) -> i32;
    }

    const MSGFLT_ALLOW: u32 = 1;
    const TASKBAR_SUBCLASS_ID: usize = 0xFA2E_0001;
    const THBN_CLICKED: u16 = 0x1800;
    const BTN_PREV: u32 = 41001;
    const BTN_TOGGLE: u32 = 41002;
    const BTN_NEXT: u32 = 41003;
    const BTN_MUTE: u32 = 41004;
    const ICON_DIM: usize = 32;

    struct TaskbarIcons {
        prev: isize,
        play: isize,
        pause: isize,
        next: isize,
        vol_on: isize,
        vol_muted: isize,
    }

    static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    static ICONS: OnceLock<TaskbarIcons> = OnceLock::new();
    static TASKBAR_CREATED_MSG: AtomicU32 = AtomicU32::new(0);
    static BUTTONS_ADDED: AtomicBool = AtomicBool::new(false);
    static LAST_PLAYING: AtomicBool = AtomicBool::new(false);
    static LAST_MUTED: AtomicBool = AtomicBool::new(false);

    #[derive(Clone, Copy)]
    enum GlyphKind {
        Prev,
        Play,
        Pause,
        Next,
        VolOn,
        VolMuted,
    }

    fn glyph_color_at(kind: GlyphKind, x: i32, y: i32) -> Option<[u8; 4]> {
        let fx = x as f32;
        let fy = y as f32;
        match kind {
            GlyphKind::Prev => {
                let on_bar = (6..=9).contains(&x) && (7..=24).contains(&y);
                let on_tri = if (11..=25).contains(&x) {
                    let t = (fx - 11.0) / 14.0;
                    (fy - 15.5).abs() <= 8.5 * t
                } else {
                    false
                };
                if on_bar || on_tri {
                    Some([248, 250, 252, 255])
                } else {
                    None
                }
            }
            GlyphKind::Next => {
                let on_tri = if (6..=20).contains(&x) {
                    let t = (20.0 - fx) / 14.0;
                    (fy - 15.5).abs() <= 8.5 * t
                } else {
                    false
                };
                let on_bar = (22..=25).contains(&x) && (7..=24).contains(&y);
                if on_bar || on_tri {
                    Some([248, 250, 252, 255])
                } else {
                    None
                }
            }
            GlyphKind::Play => {
                let dx = fx - 15.5;
                let dy = fy - 15.5;
                let dist = (dx * dx + dy * dy).sqrt();
                if dist > 14.0 {
                    return None;
                }
                let in_tri = if (12..=23).contains(&x) {
                    let t = (23.0 - fx) / 11.0;
                    (fy - 15.5).abs() <= 6.8 * t
                } else {
                    false
                };
                if in_tri {
                    Some([11, 12, 14, 255])
                } else {
                    Some([125, 180, 255, 255])
                }
            }
            GlyphKind::Pause => {
                let dx = fx - 15.5;
                let dy = fy - 15.5;
                let dist = (dx * dx + dy * dy).sqrt();
                if dist > 14.0 {
                    return None;
                }
                let in_bars =
                    ((10..=13).contains(&x) || (18..=21).contains(&x)) && (9..=22).contains(&y);
                if in_bars {
                    Some([11, 12, 14, 255])
                } else {
                    Some([245, 166, 91, 255])
                }
            }
            GlyphKind::VolOn => {
                let box_part = (5..=9).contains(&x) && (12..=19).contains(&y);
                let cone = if (10..=17).contains(&x) {
                    let half = 3.5 + ((fx - 10.0) / 7.0) * 5.0;
                    (fy - 15.5).abs() <= half
                } else {
                    false
                };
                let dx = fx - 17.0;
                let dy = fy - 15.5;
                let r = (dx * dx + dy * dy).sqrt();
                let wave1 = dx > 1.5 && (r - 5.2).abs() <= 1.15;
                let wave2 = dx > 2.5 && (r - 9.2).abs() <= 1.15;
                if box_part || cone || wave1 || wave2 {
                    Some([248, 250, 252, 255])
                } else {
                    None
                }
            }
            GlyphKind::VolMuted => {
                let box_part = (5..=9).contains(&x) && (12..=19).contains(&y);
                let cone = if (10..=16).contains(&x) {
                    let half = 3.5 + ((fx - 10.0) / 6.0) * 4.5;
                    (fy - 15.5).abs() <= half
                } else {
                    false
                };
                let slash1 = (19..=26).contains(&x)
                    && (11..=20).contains(&y)
                    && ((x - 19) - (y - 12)).abs() <= 1;
                let slash2 = (19..=26).contains(&x)
                    && (11..=20).contains(&y)
                    && ((26 - x) - (y - 12)).abs() <= 1;
                if slash1 || slash2 {
                    Some([245, 166, 91, 255])
                } else if box_part || cone {
                    Some([180, 190, 204, 255])
                } else {
                    None
                }
            }
        }
    }

    fn create_glyph_hicon(kind: GlyphKind) -> HICON {
        let w = ICON_DIM;
        let h = ICON_DIM;
        let xor_bytes = w * h * 4;
        let mask_stride = ((w + 31) / 32) * 4;
        let and_bytes = mask_stride * h;
        let mut buf = Vec::with_capacity(40 + xor_bytes + and_bytes);

        // 40-byte BITMAPINFOHEADER for 32-bit BGRA ICO DIB (biHeight = 2 * h, biSizeImage = XOR + AND)
        buf.extend_from_slice(&40u32.to_le_bytes());
        buf.extend_from_slice(&(w as i32).to_le_bytes());
        buf.extend_from_slice(&((h * 2) as i32).to_le_bytes());
        buf.extend_from_slice(&1u16.to_le_bytes());
        buf.extend_from_slice(&32u16.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        buf.extend_from_slice(&((xor_bytes + and_bytes) as u32).to_le_bytes());
        buf.extend_from_slice(&0i32.to_le_bytes());
        buf.extend_from_slice(&0i32.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());

        let mut alpha_map = vec![0u8; w * h];
        let mut pixel_bgra = vec![[0u8; 4]; w * h];
        for y in 0..h {
            for x in 0..w {
                let idx = y * w + x;
                if let Some([r, g, b, a]) = glyph_color_at(kind, x as i32, y as i32) {
                    pixel_bgra[idx] = [b, g, r, a];
                    alpha_map[idx] = a;
                } else {
                    let mut near = false;
                    for dy in -1..=1 {
                        for dx in -1..=1 {
                            if dx == 0 && dy == 0 {
                                continue;
                            }
                            let nx = x as i32 + dx;
                            let ny = y as i32 + dy;
                            if nx >= 0
                                && ny >= 0
                                && nx < w as i32
                                && ny < h as i32
                                && glyph_color_at(kind, nx, ny).is_some()
                            {
                                near = true;
                            }
                        }
                    }
                    if near {
                        pixel_bgra[idx] = [14, 12, 11, 200];
                        alpha_map[idx] = 200;
                    }
                }
            }
        }

        // Bottom-up XOR BGRA pixel buffer
        for y in (0..h).rev() {
            for x in 0..w {
                buf.extend_from_slice(&pixel_bgra[y * w + x]);
            }
        }

        // Bottom-up 1-bit AND transparency mask
        for y in (0..h).rev() {
            let mut row = vec![0u8; mask_stride];
            for x in 0..w {
                if alpha_map[y * w + x] == 0 {
                    row[x / 8] |= 1 << (7 - (x % 8));
                }
            }
            buf.extend_from_slice(&row);
        }

        let raw = unsafe {
            CreateIconFromResourceEx(
                buf.as_ptr(),
                buf.len() as u32,
                1,
                0x0003_0000,
                w as i32,
                h as i32,
                0,
            )
        };
        HICON(raw)
    }

    fn get_icons() -> &'static TaskbarIcons {
        ICONS.get_or_init(|| TaskbarIcons {
            prev: create_glyph_hicon(GlyphKind::Prev).0 as isize,
            play: create_glyph_hicon(GlyphKind::Play).0 as isize,
            pause: create_glyph_hicon(GlyphKind::Pause).0 as isize,
            next: create_glyph_hicon(GlyphKind::Next).0 as isize,
            vol_on: create_glyph_hicon(GlyphKind::VolOn).0 as isize,
            vol_muted: create_glyph_hicon(GlyphKind::VolMuted).0 as isize,
        })
    }

    fn encode_tip(text: &str) -> [u16; 260] {
        let mut tip = [0u16; 260];
        for (idx, unit) in text.encode_utf16().take(259).enumerate() {
            tip[idx] = unit;
        }
        tip
    }

    fn build_buttons(playing: bool, muted: bool, track_label: Option<&str>) -> [THUMBBUTTON; 4] {
        let icons = get_icons();
        let toggle_tip = match (playing, track_label) {
            (true, Some(lbl)) if !lbl.is_empty() => format!("Pause — {lbl}"),
            (false, Some(lbl)) if !lbl.is_empty() => format!("Play — {lbl}"),
            (true, _) => "Pause".to_string(),
            (false, _) => "Play".to_string(),
        };

        [
            THUMBBUTTON {
                dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId: BTN_PREV,
                iBitmap: 0,
                hIcon: HICON(icons.prev as *mut c_void),
                szTip: encode_tip("Previous Track"),
                dwFlags: THBF_ENABLED,
            },
            THUMBBUTTON {
                dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId: BTN_TOGGLE,
                iBitmap: 0,
                hIcon: HICON((if playing { icons.pause } else { icons.play }) as *mut c_void),
                szTip: encode_tip(&toggle_tip),
                dwFlags: THBF_ENABLED,
            },
            THUMBBUTTON {
                dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId: BTN_NEXT,
                iBitmap: 0,
                hIcon: HICON(icons.next as *mut c_void),
                szTip: encode_tip("Next Track"),
                dwFlags: THBF_ENABLED,
            },
            THUMBBUTTON {
                dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId: BTN_MUTE,
                iBitmap: 0,
                hIcon: HICON((if muted { icons.vol_muted } else { icons.vol_on }) as *mut c_void),
                szTip: encode_tip(if muted { "Unmute Audio" } else { "Mute Audio" }),
                dwFlags: THBF_ENABLED,
            },
        ]
    }

    fn apply_buttons(
        hwnd: HWND,
        playing: bool,
        muted: bool,
        current_time: f64,
        duration: f64,
        track_label: Option<&str>,
        force_add: bool,
    ) {
        LAST_PLAYING.store(playing, Ordering::SeqCst);
        LAST_MUTED.store(muted, Ordering::SeqCst);
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let taskbar: ITaskbarList3 =
                match CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER) {
                    Ok(tb) => tb,
                    Err(_) => return,
                };
            if taskbar.HrInit().is_err() {
                return;
            }

            let buttons = build_buttons(playing, muted, track_label);
            if force_add || !BUTTONS_ADDED.load(Ordering::SeqCst) {
                if taskbar.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                    BUTTONS_ADDED.store(true, Ordering::SeqCst);
                }
                let _ = taskbar.ThumbBarUpdateButtons(hwnd, &buttons);
            } else if taskbar.ThumbBarUpdateButtons(hwnd, &buttons).is_err() {
                if taskbar.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                    BUTTONS_ADDED.store(true, Ordering::SeqCst);
                }
            }

            if duration > 0.0 && current_time >= 0.0 {
                let pct = ((current_time / duration).clamp(0.0, 1.0) * 1000.0) as u64;
                let _ = taskbar.SetProgressState(
                    hwnd,
                    if playing { TBPF_NORMAL } else { TBPF_PAUSED },
                );
                let _ = taskbar.SetProgressValue(hwnd, pct, 1000);
            } else {
                let _ = taskbar.SetProgressState(hwnd, TBPF_NOPROGRESS);
            }

            if let Some(lbl) = track_label {
                let tooltip = if lbl.is_empty() {
                    "FAZER".to_string()
                } else if playing {
                    format!("Playing: {lbl}")
                } else {
                    format!("Paused: {lbl}")
                };
                let wide: Vec<u16> = tooltip.encode_utf16().chain(std::iter::once(0)).collect();
                let _ = taskbar.SetThumbnailTooltip(hwnd, PCWSTR(wide.as_ptr()));
            }
        }
    }

    fn dispatch_transport_action(action: &'static str) {
        if let Some(app) = APP_HANDLE.get() {
            let _ = app.emit("fazer-taskbar-transport", action);
            if let Some(win) = app.get_webview_window("main") {
                let script = format!(
                    "window.dispatchEvent(new CustomEvent('fazer:taskbar-transport', {{ detail: {{ action: '{action}' }} }}));"
                );
                let _ = win.eval(&script);
            }
        }
    }

    unsafe extern "system" fn subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        subclass_id: usize,
        _ref_data: usize,
    ) -> LRESULT {
        let created_msg = TASKBAR_CREATED_MSG.load(Ordering::Relaxed);
        if created_msg != 0 && msg == created_msg {
            BUTTONS_ADDED.store(false, Ordering::SeqCst);
            apply_buttons(
                hwnd,
                LAST_PLAYING.load(Ordering::SeqCst),
                LAST_MUTED.load(Ordering::SeqCst),
                0.0,
                0.0,
                None,
                true,
            );
        } else if msg == WM_COMMAND {
            let hi = ((wparam.0 >> 16) & 0xffff) as u16;
            let lo = (wparam.0 & 0xffff) as u32;
            if hi == THBN_CLICKED {
                match lo {
                    BTN_PREV => {
                        dispatch_transport_action("prev");
                        return LRESULT(0);
                    }
                    BTN_TOGGLE => {
                        dispatch_transport_action("toggle");
                        return LRESULT(0);
                    }
                    BTN_NEXT => {
                        dispatch_transport_action("next");
                        return LRESULT(0);
                    }
                    BTN_MUTE => {
                        dispatch_transport_action("mute");
                        return LRESULT(0);
                    }
                    _ => {}
                }
            }
        } else if msg == WM_NCDESTROY {
            let _ = RemoveWindowSubclass(hwnd, Some(subclass_proc), subclass_id);
        }

        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    pub fn init_taskbar_controls(window: &WebviewWindow) {
        let _ = APP_HANDLE.set(window.app_handle().clone());
        let raw_hwnd = match window.hwnd() {
            Ok(h) => h.0 as isize,
            Err(_) => return,
        };
        let _ = window.run_on_main_thread(move || {
            let hwnd = HWND(raw_hwnd as *mut c_void);
            unsafe {
                let msg_wide: Vec<u16> = "TaskbarButtonCreated"
                    .encode_utf16()
                    .chain(std::iter::once(0))
                    .collect();
                let msg_id = RegisterWindowMessageW(PCWSTR(msg_wide.as_ptr()));
                TASKBAR_CREATED_MSG.store(msg_id, Ordering::SeqCst);
                let _ = ChangeWindowMessageFilterEx(
                    hwnd.0,
                    msg_id,
                    MSGFLT_ALLOW,
                    std::ptr::null_mut(),
                );
                let _ = ChangeWindowMessageFilterEx(
                    hwnd.0,
                    WM_COMMAND,
                    MSGFLT_ALLOW,
                    std::ptr::null_mut(),
                );
                let _ = SetWindowSubclass(hwnd, Some(subclass_proc), TASKBAR_SUBCLASS_ID, 0);
            }
            // Also register immediately in case TaskbarButtonCreated already fired before setup
            apply_buttons(hwnd, false, false, 0.0, 0.0, None, true);
        });
    }

    pub fn update_taskbar_controls(
        window: &WebviewWindow,
        playing: bool,
        muted: bool,
        current_time: f64,
        duration: f64,
        title: &str,
        artist: &str,
    ) {
        let _ = APP_HANDLE.set(window.app_handle().clone());
        let raw_hwnd = match window.hwnd() {
            Ok(h) => h.0 as isize,
            Err(_) => return,
        };
        let label = match (title.trim(), artist.trim()) {
            ("", "") => String::new(),
            (t, "") => t.to_string(),
            ("", a) => a.to_string(),
            (t, a) => format!("{t} — {a}"),
        };
        let _ = window.run_on_main_thread(move || {
            let hwnd = HWND(raw_hwnd as *mut c_void);
            apply_buttons(hwnd, playing, muted, current_time, duration, Some(&label), false);
        });
    }
}
