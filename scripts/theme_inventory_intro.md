## Views and where their look comes from

Go2 Ctrl styles its own components in `frontend/src/app.css` on top of the vendored dim-app classes (`dim-btn`,
`dim-badge`, `dim-panel`, `dim-modal`, `dim-toast`, ...), which read Desktop's tokens and are not listed below.

| view | component | notes |
|---|---|---|
| robots panel | `App` `.panel`, `RobotCard`, `SweepStatus`, `ManualDrive`, `Accounts`, `Help` (`Panel.tsx`) | avatars are `--cat-1..4` (`util.ts colorFor`) |
| hotspots | `Hotspots`, `ConnectDialog`, `DriveAskDialog`, `HotspotBanner` (`Hotspot.tsx`) | |
| setup guide | `Setup.tsx` (welcome, find, Wi-Fi, address) | |
| drive view | `Control.tsx`: camera, top bar, `Batteries`, `MotorHeat`, `RecordButton`, commands, d-pad, `Sticks` | controls over live video use fixed dark/white backings: (b), a candidate for the new `overlay` group |
| overheat | `OverheatWarning` (`Control.tsx`) | |
| recordings | `Recordings.tsx`, `RecordOptions.tsx` | |
| glass-to-glass | `GlassToGlass.tsx`, `glassToGlass.ts` | the QR timing code is black on white: (c) |
| disk full | `StorageWarning` (`App.tsx`) | |
