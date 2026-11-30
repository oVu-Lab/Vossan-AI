# Platform Limitations (Web / PWA)

Vossan AI is transparent about what modern Web / PWA browsers support versus what requires a native OS application:

| Capability | Web / PWA Status | Honest Explanation |
|---|---|---|
| **Offline Local Storage** | Supported | Full IndexedDB storage via Dexie works offline and persists across reloads. |
| **Installable PWA** | Supported | Installable on Chromium desktop/Android via `beforeinstallprompt` and iOS Safari via Share → Add to Home Screen. |
| **Focus Timer & Ambient Audio** | Supported | Accurate chronometer and on-device Web Audio brown-noise synthesizer run locally. |
| **OS-Level App / Website Blocking** | Not Supported on Web | Browsers cannot block external apps or system domains. Vossan AI provides intentional distraction logging, a personal blocklist reference, and focus ritual steps instead. |
| **Background Push Reminders** | Partial | Browser Notification API delivers reminders while the app is open; reliable background push when closed requires a native app or Web Push backend. |
| **Multi-Device Sync & Community** | Local-Only Today | Data stays on-device by default. Clean `SyncEngine` and `SocialService` interfaces exist for future opt-in expansion without faking remote multiplayer features today. |
| **Camera Mirror (Posture)** | Supported (Device-Dependent) | Uses local `getUserMedia` only; never uploads frames; full manual ergonomic checklist works without a camera. |
