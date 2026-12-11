// The theme-test page's stand-ins: a fixed clock, a seeded Math.random, and no network (fetch answers from the
// section's fixtures, sockets and WebRTC never connect). Imported first, before any app module runs.

export const NOW = Date.UTC(2026, 10, 20, 15, 4, 0)

const RealDate = Date
class FixedDate extends RealDate {
    constructor(...args: unknown[]) {
        if (args.length === 0) {
            super(NOW)
        } else {
            // @ts-ignore: Date's overloads
            super(...args)
        }
    }
    static override now() {
        return NOW
    }
}
globalThis.Date = FixedDate as DateConstructor

let seed = 42
Math.random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
}

/** path (relative, no leading "./") → JSON answer; a function gets the method and body */
export type Routes = Record<string, unknown | ((method: string, body: unknown) => unknown)>
let routes: Routes = {}
export function setRoutes(next: Routes) {
    routes = next
}

globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url, location.href)
    const method = (init?.method ?? "GET").toUpperCase()
    const base = new URL(".", location.href).pathname
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname
    const key = Object.keys(routes).find((route) => route === `${method} ${path}`) ??
        Object.keys(routes).find((route) => route === path)
    let body: unknown = {}
    if (key) {
        const value = routes[key]
        body = typeof value === "function"
            ? value(method, init?.body ? JSON.parse(String(init.body)) : undefined)
            : value
        if (body instanceof Response) {
            return Promise.resolve(body)
        }
    } else if (path.startsWith("/gateways/desktop/themes")) {
        // a Desktop without the themes API: onTheme falls back to the page's own /theme.css values
        return Promise.resolve(new Response("", { status: 404 }))
    } else if (method === "GET") {
        console.warn(`theme-test: no fixture for ${method} ${path}`)
    }
    return Promise.resolve(
        new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
    )
}

/** what a socket to a URL ending in a key receives, once it "opens" (JSON-encoded); every other socket never opens */
let socketMessages: Record<string, unknown[]> = {}
export function setSocketMessages(next: Record<string, unknown[]>) {
    socketMessages = next
}

class NoSocket extends EventTarget {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3
    readyState = 0
    binaryType = "blob"
    onopen: unknown = null
    onmessage: unknown = null
    onclose: unknown = null
    onerror: unknown = null
    url: string
    constructor(url: string | URL) {
        super()
        this.url = String(url)
        const path = new URL(this.url).pathname
        const key = Object.keys(socketMessages).find((suffix) => path.endsWith(suffix))
        if (key) {
            setTimeout(() => {
                this.readyState = 1
                ;(this.onopen as ((e: Event) => void) | null)?.(new Event("open"))
                for (const message of socketMessages[key]) {
                    ;(this.onmessage as ((e: MessageEvent) => void) | null)?.(
                        new MessageEvent("message", { data: JSON.stringify(message) }),
                    )
                }
            }, 0)
        }
    }
    send() {}
    close() {}
}
globalThis.WebSocket = NoSocket as unknown as typeof WebSocket

class NoPeer extends EventTarget {
    connectionState = "new"
    iceGatheringState = "new"
    localDescription = null
    ontrack = null
    onconnectionstatechange = null
    addTransceiver() {}
    createDataChannel() {
        return Object.assign(new EventTarget(), { readyState: "connecting", send() {}, close() {} })
    }
    createOffer() {
        return new Promise(() => {})
    }
    setLocalDescription() {
        return Promise.resolve()
    }
    setRemoteDescription() {
        return Promise.resolve()
    }
    close() {}
}
globalThis.RTCPeerConnection = NoPeer as unknown as typeof RTCPeerConnection
// no WebCodecs: the camera's WebSocket fallback stays off
// @ts-ignore: deleting a global
delete globalThis.VideoDecoder
class NoEventSource extends EventTarget {
    close() {}
}
// @ts-ignore: a stand-in
globalThis.EventSource = NoEventSource
navigator.getGamepads = () => []

/** Fixed per-section localStorage: the app's own keys live in this page's memory, seeded with `values` (so a section's
 * folds and choices never reach another section, or the next shot); Desktop's portal.* and dimos.theme* keys stay the real ones. */
export function resetStorage(values: Record<string, unknown>) {
    const memory = new Map(Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
    const own = (key: string) => !String(key).startsWith("portal.") && !String(key).startsWith("dimos.theme")
    const { getItem, setItem, removeItem } = Storage.prototype
    Storage.prototype.getItem = function (key: string) {
        return own(key) ? memory.get(key) ?? null : getItem.call(this, key)
    }
    Storage.prototype.setItem = function (key: string, value: string) {
        own(key) ? memory.set(key, String(value)) : setItem.call(this, key, value)
    }
    Storage.prototype.removeItem = function (key: string) {
        own(key) ? memory.delete(key) : removeItem.call(this, key)
    }
}

/** Resolves with the first element matching `selector` (waits for it to render). */
export function element<T extends Element = HTMLElement>(selector: string): Promise<T> {
    return new Promise((resolve) => {
        const found = document.querySelector<T & Element>(selector)
        if (found) {
            return resolve(found as T)
        }
        const observer = new MutationObserver(() => {
            const el = document.querySelector(selector)
            if (el) {
                observer.disconnect()
                resolve(el as T)
            }
        })
        observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    })
}

// a timer, not requestAnimationFrame: headless Chrome under a virtual-time budget may never paint a frame
export const frame = () => new Promise((r) => setTimeout(r, 16))

/** Clicks each selector in turn, once it's rendered and enabled. */
export async function clickAll(selectors: string[]) {
    for (const selector of selectors) {
        const el = await element(`${selector}:not(:disabled)`)
        await frame()
        ;(el as HTMLElement).click()
    }
}

/** Makes "(pointer: coarse)" match: the touch layouts (on-screen sticks) */
export function coarsePointer() {
    const real = globalThis.matchMedia.bind(globalThis)
    globalThis.matchMedia = (query: string) => {
        if (!/pointer:\s*coarse/.test(query)) {
            return real(query)
        }
        return {
            matches: true,
            media: query,
            onchange: null,
            addEventListener() {},
            removeEventListener() {},
            addListener() {},
            removeListener() {},
            dispatchEvent: () => false,
        } as MediaQueryList
    }
}

/** A fixed picture for a camera view (a room with a floor grid, a doorway and a box), as a data URL. */
export function cameraPicture(width = 1280, height = 720, type = "image/png"): string {
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    paintCamera(canvas.getContext("2d")!, width, height)
    return canvas.toDataURL(type, 0.9)
}

/** Paints the fixed camera picture onto `g`. */
export function paintCamera(g: CanvasRenderingContext2D, width: number, height: number) {
    const sky = g.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, "#c9ccd1") // theme-ok: the fake camera picture (data, not style)
    sky.addColorStop(0.55, "#9da3ab") // theme-ok: the fake camera picture (data, not style)
    sky.addColorStop(0.551, "#6d655c") // theme-ok: the fake camera picture (data, not style)
    sky.addColorStop(1, "#4a443d") // theme-ok: the fake camera picture (data, not style)
    g.fillStyle = sky
    g.fillRect(0, 0, width, height)
    g.strokeStyle = "rgba(255,255,255,0.18)" // theme-ok: the fake camera picture (data, not style)
    g.lineWidth = 2
    const horizon = height * 0.55
    for (let i = -10; i <= 10; i++) {
        g.beginPath()
        g.moveTo(width / 2 + i * 40 * (width / 1280), horizon)
        g.lineTo(width / 2 + i * 260 * (width / 1280), height)
        g.stroke()
    }
    for (let k = 1; k < 8; k++) {
        const y = horizon + (height - horizon) * (k / 8) ** 1.6
        g.beginPath()
        g.moveTo(0, y)
        g.lineTo(width, y)
        g.stroke()
    }
    g.fillStyle = "#3b3f46" // theme-ok: the fake camera picture (data, not style)
    g.fillRect(width * 0.62, height * 0.22, width * 0.12, height * 0.33)
    g.fillStyle = "#b07a3a" // theme-ok: the fake camera picture (data, not style)
    g.fillRect(width * 0.22, height * 0.45, width * 0.16, height * 0.2)
    g.fillStyle = "#8c5f2c" // theme-ok: the fake camera picture (data, not style)
    g.fillRect(width * 0.22, height * 0.45, width * 0.16, height * 0.04)
}

/** The picture as one MJPEG part stream (a multipart response that never ends), for views that parse api/camera/stream */
export function mjpegResponse(): Response {
    const dataUrl = cameraPicture(640, 360, "image/jpeg")
    const jpeg = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0))
    const head = new TextEncoder().encode(
        `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\nX-Timestamp: ${NOW}\r\n\r\n`,
    )
    return new Response(
        new ReadableStream({
            start(controller) {
                controller.enqueue(head)
                controller.enqueue(jpeg)
                // never closed: a live stream
            },
        }),
        { status: 200, headers: { "content-type": "multipart/x-mixed-replace; boundary=frame" } },
    )
}

/** Resolves once `test()` is true (checked every 50 ms). */
export async function until(test: () => boolean) {
    while (!test()) {
        await new Promise((r) => setTimeout(r, 50))
    }
}

/** Two painted frames: a WebGL view's render loop has drawn what it was given. */
export const painted = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

/** Tells the shooter (cdp_shots.ts) the page is drawn: html[data-theme-test-ready="1"]. */
export async function markReady(drawn: () => boolean = () => true) {
    await until(drawn)
    await document.fonts.ready
    await painted()
    document.documentElement.dataset.themeTestReady = "1"
}

/** The all-sections page: ready once every section frame in view says it is. */
export function markOverviewReady() {
    void markReady(() =>
        [...document.querySelectorAll("iframe")].every((frame) => {
            const box = frame.getBoundingClientRect()
            if (box.top >= innerHeight || box.bottom <= 0) {
                return true
            }
            return frame.contentDocument?.documentElement.dataset.themeTestReady === "1"
        })
    )
}
