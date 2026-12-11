// The theme-test page (theme-test.html): the real App in fixed states, one section each, for screenshots in every
// skin. ?section=<name> shows one full-window section; without it every section is stacked (each in its own frame).
// the stand-ins (clock, network) are installed before any app module runs: the app's modules are imported below,
// dynamically, after stubs.ts has run
import {
    cameraPicture,
    clickAll,
    coarsePointer,
    element,
    frame,
    markOverviewReady,
    markReady,
    NOW,
    resetStorage,
    setRoutes,
} from "./stubs.ts"
import "../dim-app/source/theme.css"
import "../app.css"
import type { Drive, Recording, RecordState, Robot, Settings, State } from "../state.ts"

const robot = (key: string, name: string, extra: Partial<Robot>): Robot => ({
    key,
    name,
    customName: null,
    bleName: `Go2_${key}`,
    serial: `B42D2000P${key}`,
    bleId: `ble-${key}`,
    ip: null,
    ipSource: null,
    lanMac: null,
    bleMac: null,
    matched: "ble",
    arpOnly: false,
    hasAesKey: false,
    canProvisionWifi: true,
    ...extra,
})

const ROBOTS: Robot[] = [
    robot("7F3A", "Go2 7F3A", {
        customName: "Lab dog",
        ip: "192.168.1.42",
        ipSource: "scan",
        lanMac: "a4:5e:60:12:7f:3a",
        matched: "ble+arp",
        hasAesKey: true,
    }),
    robot("91C0", "Go2 91C0", {
        ip: "192.168.1.57",
        ipSource: "remembered",
        lanMac: "a4:5e:60:12:91:c0",
        matched: "lan",
    }),
    robot("B2E4", "Go2 B2E4", {}),
    robot("arp-1", "Possible Go2", {
        ip: "192.168.1.88",
        ipSource: "scan",
        lanMac: "a4:5e:60:00:11:22",
        matched: "oui",
        arpOnly: true,
        bleName: null,
        serial: null,
        bleId: null,
    }),
]

const SETTINGS: Settings = {
    autoUpload: true,
    recordOptions: {
        directory: "~/dimos/recordings",
        format: "db",
        compression: "zstd",
        imageFormat: "jpeg",
        recordNew: true,
        logs: true,
        topics: { color_image: true, lidar: true, odom: true, imu: false },
        rates: { color_image: 15, lidar: 10 },
    },
}

const RECORDING: RecordState = {
    active: true,
    file: "go2_lab-dog_2026-11-20_14-58-12.db",
    path: "/Users/demo/dimos/recordings/go2_lab-dog_2026-11-20_14-58-12.db",
    startedAt: NOW - 348_000,
    seconds: 348,
    messages: 48213,
    bytes: 612_000_000,
    skipped: 0,
    lidarSilentS: null,
    error: null,
    machineId: "mac-demo",
    streams: [{ topic: "color_image", bytesPerSecond: 1_200_000 }, { topic: "lidar", bytesPerSecond: 540_000 }],
    dropped: 2,
    topics: { color_image: 5210, lidar: 3480, odom: 34800 },
    robot: "7F3A",
    dryRun: false,
}

const rec = (n: number, extra: Partial<Recording>): Recording => ({
    file: `go2_lab-dog_2026-11-${String(20 - n).padStart(2, "0")}_10-00-00.db`,
    name: `go2_lab-dog_2026-11-${String(20 - n).padStart(2, "0")}_10-00-00`,
    path: `/Users/demo/dimos/recordings/rec${n}.db`,
    id: `rec${n}`,
    bytes: 380_000_000 + n * 91_000_000,
    startedAt: NOW - n * 86_400_000 - 3_600_000,
    seconds: 420 + n * 37,
    robot: "7F3A",
    recording: false,
    recovered: false,
    mock: false,
    upload: null,
    ...extra,
})

const RECORDINGS: Recording[] = [
    rec(0, { recording: true, seconds: null, upload: null }),
    rec(1, {
        upload: { state: "uploading", bytesDone: 220_000_000, bytesTotal: 471_000_000, etaSeconds: 95, auto: true },
    }),
    rec(2, { upload: { state: "done", link: "https://example.invalid/rec2" } }),
    rec(3, { upload: { state: "failed", error: "The connection dropped", attempts: 3 } }),
    rec(4, { upload: { state: "queued" }, recovered: true }),
    rec(5, { upload: null }),
]

const DRIVE: Drive = {
    active: true,
    robot: "7F3A",
    ip: "192.168.1.42",
    name: "Lab dog",
    dryRun: false,
    status: "ready",
    error: null,
    mode: "stand",
    velocity: { forward: 0, strafe: 0, turn: 0, run: false },
    moving: false,
    video: true,
    lastCommand: { name: "stand_up", label: "Stand up", at: NOW - 30_000, sent: true, dryRun: false },
    light: true,
    obstacleAvoidance: true,
    battery: 64,
    batteryLeft: 2580,
    hottestMotor: { celsius: 69, joint: "FR calf" },
    overheat: null,
    startedAt: NOW - 400_000,
}

const COMMANDS = [
    { name: "stand_up", label: "Stand up", description: "Stand up from lying down" },
    { name: "sit", label: "Sit", description: "Sit down" },
    { name: "hello", label: "Hello", description: "Wave a paw" },
    { name: "stretch", label: "Stretch", description: "Stretch" },
    { name: "dance1", label: "Dance", description: "Dance" },
    { name: "recovery_stand", label: "Recover", description: "Get up after a fall" },
]

const base: State = {
    robots: ROBOTS,
    scan: {
        scanning: false,
        lastCount: 4,
        notice: null,
        sweep: {
            status: "done",
            phase: "done",
            iface: "en0",
            ip: "192.168.1.20",
            subnet: "192.168.1.0/24",
            swept: "192.168.1.0/24",
            partial: false,
            fullHosts: 254,
            sent: 254,
            total: 254,
            alive: 17,
            method: "arp",
        },
        keys: { saved: 2, fleet: 5 },
    },
    wifi: { status: "idle" },
    drive: { active: false },
    network: {
        ssid: "OfficeNet",
        ssidStatus: "ok",
        mock: false,
        battery: { percent: 81, state: "discharging", secondsLeft: 15_300 },
    },
    accounts: [{
        email: "fleet@example.com",
        lastPull: NOW - 7_200_000,
        pulling: false,
        error: null,
        robots: [{ sn: "B42D2000P7F3A", alias: "Lab dog", hasKey: true }, {
            sn: "B42D2000P91C0",
            alias: "",
            hasKey: false,
        }],
    }],
    commands: COMMANDS,
    setup: { step: "done", robot: null },
    record: { active: false },
    recordings: RECORDINGS,
    settings: SETTINGS,
    hotspot: {
        status: "idle",
        ssid: null,
        previous: null,
        adopted: false,
        error: null,
        ip: "192.168.12.1",
        platform: "macos",
        canScan: true,
        saved: [],
    },
    storage: { low: false },
}

type Section = {
    title: string
    state: State
    storage?: Record<string, unknown>
    clicks?: string[]
    camera?: boolean
    /** a touch screen's layout (on-screen sticks) */
    coarse?: boolean
}

const driving: State = { ...base, drive: DRIVE, record: RECORDING }

export const SECTIONS: Record<string, Section> = {
    robots: { title: "Robots panel: found dogs, sweep, AES keys", state: base },
    "robot-menu": {
        title: "Robot card: menu open",
        state: base,
        clicks: ['[data-key="7F3A"] [data-ui="panel.robot_menu"]'],
    },
    "robot-details": {
        title: "Robot card: details",
        state: base,
        clicks: ['[data-key="7F3A"] [data-ui="panel.robot_menu"]', '[data-key="7F3A"] [data-ui="panel.details"]'],
    },
    "robot-wifi": {
        title: "Robot card: Wi-Fi form",
        state: base,
        clicks: ['[data-key="B2E4"] [data-ui="panel.wifi"]'],
    },
    accounts: {
        title: "Unitree accounts and help",
        state: base,
        clicks: ['[data-ui="panel.accounts_toggle"]', '[data-ui="panel.help_toggle"]'],
    },
    hotspot: {
        title: "Hotspot failed, and the join dialog",
        state: {
            ...base,
            hotspot: {
                ...base.hotspot,
                status: "error",
                ssid: "Go2-B2E4",
                previous: "OfficeNet",
                error: "The dog's hotspot didn't answer",
            },
        },
        clicks: ['[data-ui="hotspot.connect"]'],
    },
    "hotspot-linked": {
        title: "On a dog's hotspot: drive it?",
        state: {
            ...base,
            hotspot: { ...base.hotspot, status: "linked", ssid: "Go2-B2E4", previous: "OfficeNet", adopted: true },
        },
    },
    empty: {
        title: "No robot found",
        state: { ...base, robots: [], scan: { ...base.scan, lastCount: 0, sweep: null, keys: { saved: 0, fleet: 0 } } },
    },
    "setup-find": { title: "Setup guide: find", state: { ...base, setup: { step: "find", robot: null } } },
    "setup-wifi": {
        title: "Setup guide: Wi-Fi",
        state: {
            ...base,
            setup: {
                step: "wifi",
                robot: {
                    key: "B2E4",
                    name: "Go2 B2E4",
                    ip: null,
                    serial: "B42D2000PB2E4",
                    bleId: "ble-B2E4",
                    hasAesKey: false,
                },
            },
            wifi: {
                status: "error",
                robot: "B2E4",
                ssid: "OfficeNet",
                error: "The dog didn't confirm the network",
                log: ["connecting over Bluetooth", "sent the credentials", "no answer in 30 s"],
            },
        },
    },
    drive: { title: "Driving: camera, commands, batteries, recording", state: driving, camera: true },
    "drive-touch": {
        title: "Driving: on-screen sticks",
        state: { ...driving, drive: { ...DRIVE, hottestMotor: { celsius: 76, joint: "RL thigh" }, battery: 18 } },
        storage: { "go2dash.showControls": true, "go2dash.touchControls": "sticks" },
        camera: true,
        coarse: true,
    },
    "drive-dpad": {
        title: "Driving: on-screen buttons, reconnecting",
        state: {
            ...driving,
            drive: { ...DRIVE, status: "reconnecting", mode: "resting", light: false },
            record: { active: false },
        },
        storage: { "go2dash.showControls": true, "go2dash.touchControls": "buttons" },
    },
    "record-options": {
        title: "Record options",
        state: driving,
        camera: true,
        clicks: ['[data-ui="control.record_options"]'],
    },
    recordings: { title: "Recordings", state: base, clicks: ['[data-ui="app.recordings"]'] },
    overheat: {
        title: "Overheat warning",
        state: {
            ...driving,
            drive: {
                ...DRIVE,
                overheat: { celsius: 82, joint: "FL calf", at: NOW - 5000, limit: 80 },
                hottestMotor: { celsius: 82, joint: "FL calf" },
            },
        },
        camera: true,
    },
    storage: {
        title: "Disk nearly full",
        state: {
            ...base,
            storage: {
                low: true,
                freeBytes: 3_200_000_000,
                totalBytes: 256_000_000_000,
                secondsLeft: 1800,
                notUploaded: 4,
                autoUpload: false,
            },
        },
    },
}

const params = new URLSearchParams(location.search)
const name = params.get("section")
const [{ createRoot }, { App }, { initTheme }] = await Promise.all([
    import("react-dom/client"),
    import("../App.tsx"),
    import("../dim-app/source/theme.js"),
])
initTheme()

if (name && SECTIONS[name]) {
    const section = SECTIONS[name]
    resetStorage(section.storage ?? {})
    if (section.coarse) {
        coarsePointer()
    }
    setRoutes({
        "api/state": section.state,
        "api/network": {},
        "api/settings": section.state.settings,
        "api/aes-keys": { keys: [] },
        "api/cloud": { loggedIn: true, email: "fleet@example.com", available: true },
        "POST api/hotspot/scan": {
            canScan: true,
            current: "OfficeNet",
            hotspots: [
                { ssid: "Go2-B2E4", signal: -52, security: "WPA2", current: false },
                { ssid: "Go2-91C0", signal: -71, security: "WPA2", current: false },
            ],
        },
        "POST api/check-ip": { ip: "192.168.1.42", reachable: true, ms: 4, error: null },
        "/gateways/desktop/info/apps": [],
        "POST /gateways/desktop/ui/notifications": { id: "n1" },
    })
    createRoot(document.getElementById("root")!).render(<App />)
    void (async () => {
        if (section.camera) {
            const video = await element<HTMLVideoElement>(".cam-wrap video")
            video.poster = cameraPicture()
            // "the first frame arrived", until the view has taken it (its listener attaches after the first render)
            while (!document.querySelector(".cam-wrap.live")) {
                video.dispatchEvent(new Event("loadeddata"))
                await frame()
            }
        }
        await clickAll(section.clicks ?? [])
        // the camera picture (its poster) decoded, where there is one
        await markReady(() => !section.camera || !!document.querySelector(".cam-wrap.live"))
    })()
} else {
    // every section, each in its own frame (the App fills its window)
    const skin = params.get("skin")
    const root = document.getElementById("root")!
    document.body.style.overflow = "auto"
    document.documentElement.style.overflow = "auto"
    document.documentElement.style.height = "auto"
    document.body.style.height = "auto"
    root.innerHTML = Object.entries(SECTIONS).map(([id, s]) =>
        `<section class="tt-section"><h2 class="dim-label" style="box-sizing:border-box;width:100vw;padding:16px;margin:0;white-space:normal;overflow-wrap:anywhere;color:var(--dimos-desktop--primary--fg--muted)">${s.title} · <code>${id}</code></h2>` +
        `<iframe loading="lazy" title="${id}" src="?section=${id}${
            skin ? `&skin=${skin}` : ""
        }" style="display:block;width:100%;height:900px;border:0;border-top:1px solid var(--dimos-desktop--line--normal)"></iframe></section>`
    ).join("")
    markOverviewReady()
}
