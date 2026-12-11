// Theme inventory of an app's frontend: every visual value (colors, gradients, shadows, radii, fonts, canvas/SVG
// colors) by file:line, classed (a) reads a Desktop theme var, (b) hardcoded but should come from the theme (with the
// proposed token), (c) legitimately fixed (data/brand/image).
//   deno run -A scripts/theme_inventory.ts --theme-css theme.css --src frontend/src [--src ...] --fixed scripts/theme_fixed.json --title "Go2 Ctrl" --sections "a,b" > docs/theme-inventory.md
// theme_fixed.json: [{ "file": "src/x.css", "match": "#000", "line"?: 12, "reason": "camera letterbox" }] marks (c) entries
// (and { "class": "b"|"a", ... } can force another class with a reason).
import { parseArgs } from "jsr:@std/cli@1/parse-args"
import { walk } from "jsr:@std/fs@1/walk"
import { relative } from "jsr:@std/path@1"

const args = parseArgs(Deno.args, {
    string: ["theme-css", "src", "fixed", "title", "root", "exclude", "sections", "intro"],
    collect: ["src", "exclude"],
})
const root = args.root ?? Deno.cwd()
const themeCss = await Deno.readTextFile(args["theme-css"]!)
const themeTokens = new Set([...themeCss.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((m) => m[1]))
type Fixed = { file: string; match: string; line?: number; reason: string; class?: "a" | "b" | "c"; token?: string }
const fixed: Fixed[] = args.fixed ? JSON.parse(await Deno.readTextFile(args.fixed)) : []

// Portal's (the :root block) literal colors, for "nearest token" proposals
const rootBlock = /:root\s*\{([^}]*)\}/.exec(themeCss)![1]
const rootValues = new Map([...rootBlock.matchAll(/(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const PROPOSABLE = [
    "--bg",
    "--fg",
    "--muted-fg",
    "--primary",
    "--primary-fg",
    "--ok",
    "--warn",
    "--danger",
    "--info",
    "--surface",
    "--input-bg",
    "--hover",
    "--border",
    "--border-strong",
    "--hair",
    "--scrim",
    "--accent-alt",
    "--violet",
]

function parseColor(text: string): [number, number, number, number] | null {
    text = text.trim().toLowerCase()
    const named: Record<string, string> = { white: "#fff", black: "#000" }
    if (named[text]) text = named[text]
    let m = /^#([0-9a-f]{3,8})$/.exec(text)
    if (m) {
        let hex = m[1]
        if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join("")
        const n = (i: number) => parseInt(hex.slice(i, i + 2), 16)
        return [n(0), n(2), n(4), hex.length === 8 ? n(6) / 255 : 1]
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(text)
    if (m) {
        const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4])
        return [+m[1], +m[2], +m[3], a]
    }
    return null
}
const tokenColors = PROPOSABLE.map((t) => [t, parseColor(rootValues.get(t) ?? "")] as const).filter(([, c]) => c)
function nearestToken(color: string): string | null {
    const c = parseColor(color)
    if (!c) return null
    let best: string | null = null
    let bestDistance = Infinity
    for (const [token, t] of tokenColors) {
        // compare premultiplied over Portal's dark page, plus the alpha itself
        const d = Math.hypot(c[0] * c[3] - t![0] * t![3], c[1] * c[3] - t![1] * t![3], c[2] * c[3] - t![2] * t![3]) +
            120 * Math.abs(c[3] - t![3])
        if (d < bestDistance) {
            bestDistance = d
            best = token
        }
    }
    return best
}

const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^()]*\)|\b(?:white|black)\b/g
const VAR_RE = /var\((--[a-zA-Z0-9-]+)/g
const CSS_PROPS =
    /^\s*(--[a-zA-Z0-9-]+|color|background(?:-color|-image)?|border(?:-[a-z-]+)?|outline(?:-color)?|box-shadow|text-shadow|fill|stroke|filter|backdrop-filter|border-radius|font-family|font|caret-color|accent-color|text-decoration-color|mask|-webkit-mask|stop-color)\s*:\s*(.+?);?\s*$/

type Entry = {
    file: string
    line: number
    where: string
    prop: string
    value: string
    cls: "a" | "b" | "c"
    note: string
}
const entries: Entry[] = []
const localVars = new Set<string>()

function classify(file: string, line: number, where: string, prop: string, value: string, text: string) {
    const rel = file
    const override = fixed.find((f) =>
        f.file === rel && (f.line === undefined || f.line === line) && text.includes(f.match)
    )
    const tokens = [...value.matchAll(VAR_RE)].map((m) => m[1])
    const themeRefs = tokens.filter((t) => themeTokens.has(t))
    const localRefs = tokens.filter((t) => !themeTokens.has(t) && !t.startsWith("--dim-"))
    // a theme var's fallback (off Desktop only) is not a hardcoded color
    const fallbacks = [...value.matchAll(/var\((--[a-zA-Z0-9-]+)\s*,\s*((?:[^()]|\([^()]*\))*)\)/g)].filter((m) =>
        themeTokens.has(m[1])
    ).map((m) => m[2].trim())
    const bare = value.replace(
        /var\((--[a-zA-Z0-9-]+)\s*,\s*((?:[^()]|\([^()]*\))*)\)/g,
        (all, name) => themeTokens.has(name) ? `var(${name})` : all,
    )
    const colors = [...bare.matchAll(COLOR_RE)].map((m) => m[0]).filter((c) =>
        !/^(white|black)$/.test(c) || /^(color|background|fill|stroke|border)/.test(prop) ||
        /fillStyle|strokeStyle|fill=|stroke=/.test(text)
    )
    if (override) {
        entries.push({
            file,
            line,
            where,
            prop,
            value,
            cls: override.class ?? "c",
            note: override.token ? `→ ${override.token}; ${override.reason}` : override.reason,
        })
        return
    }
    const parts: string[] = []
    let cls: "a" | "b" | "c" | null = null
    if (colors.length) {
        cls = "b"
        parts.push(colors.map((c) => `${c} → ${nearestToken(c) ?? "?"}`).join(", "))
    }
    const radius = /radius/.test(prop) && !themeRefs.length && /\d+(px|%)|\d+em/.test(bare)
    if (radius) {
        cls = "b"
        const px = parseFloat(value)
        parts.push(
            /50%|999/.test(value)
                ? "→ --radius-round (circle; or (c) if the shape is functional)"
                : `→ ${px <= 4 ? "--radius-sm" : px <= 10 ? "--radius" : "--radius-lg"}`,
        )
    }
    if (/^font(-family)?$/.test(prop) && !themeRefs.length && /["']|serif|mono|sans/i.test(value)) {
        cls = "b"
        parts.push(`→ ${/mono/i.test(value) ? "--mono" : "--sans"}`)
    }
    if (
        /shadow/.test(prop) && !themeRefs.length && !/none|inherit|^[\s0px]*transparent$/.test(value) && !colors.length
    ) {
        cls = "b"
        parts.push("→ --shadow-sm/--shadow-md")
    }
    if (cls === null) {
        if (themeRefs.length) {
            cls = "a"
            parts.push(themeRefs.join(" ") + (fallbacks.length ? ` (fallback ${fallbacks.join(", ")})` : ""))
        } else if (localRefs.length) {
            parts.push(`app var ${localRefs.join(" ")}`)
            cls = "a"
        } else return
    } else if (themeRefs.length) {
        parts.push(`(also reads ${themeRefs.join(" ")})`)
    }
    entries.push({ file, line, where, prop, value, cls, note: parts.join("; ") })
}

const excludes = (args.exclude as string[]) ?? []
for (const src of args.src as string[]) {
    const items = (await Deno.stat(src)).isFile ? [{ path: src }] : await Array.fromAsync(
        walk(src, {
            exts: [".css", ".ts", ".tsx", ".js", ".jsx", ".html", ".vue", ".svelte", ".svg"],
            skip: [/node_modules/, /dist\//],
        }),
    )
    for (const item of items) {
        const file = relative(root, item.path)
        if (excludes.some((e) => file.includes(e)) || /\.test\.|theme[-_]test|themeTest/.test(file)) continue
        const lines = (await Deno.readTextFile(item.path)).split("\n")
        const isCss = file.endsWith(".css")
        let where = ""
        lines.forEach((text, index) => {
            const line = index + 1
            if (isCss) {
                const sel = /^\s*([^{}@][^{}]*?)\s*\{\s*$/.exec(text) ?? /^\s*(@[^{]+?)\s*\{\s*$/.exec(text)
                if (sel) where = sel[1].trim().slice(0, 70)
                // selectors on several lines
                else if (/,\s*$/.test(text) && !/:/.test(text.replace(/::?[a-z-]+(\(|\b)/g, ""))) {
                    where = text.trim().replace(/,$/, "").slice(0, 70)
                }
                const m = CSS_PROPS.exec(text)
                if (!m) return
                if (m[1].startsWith("--") && !themeTokens.has(m[1])) localVars.add(m[1])
                classify(file, line, where, m[1], m[2], text)
            } else {
                const fn = /(?:function|const)\s+([A-Z][A-Za-z0-9]*)\b/.exec(text) ??
                    /^(?:export )?(?:async )?function\s+([a-zA-Z0-9_]+)/.exec(text)
                if (fn) where = fn[1]
                if (/^\s*(\/\/|\*|\/\*)/.test(text)) return
                const hasColor = [...text.matchAll(COLOR_RE)].some((c) =>
                    /^#|\(/.test(c[0]) || /["'`](white|black)["'`]/.test(text)
                )
                const hasVar = /var\(--/.test(text)
                const visual =
                    /fillStyle|strokeStyle|shadowColor|fill=|stroke=|stopColor|stop-color|fill:|stroke:|color|background|Color\(|border|radius|font/i
                        .test(text)
                if (
                    !(hasColor || hasVar) ||
                    (!visual && !hasVar && !/["'`]#[0-9a-fA-F]{3,8}["'`]|0x[0-9a-fA-F]{6}/.test(text))
                ) return
                if (/^\s*import /.test(text)) return
                const prop = /fillStyle|strokeStyle|shadowColor/.exec(text)?.[0] ??
                    /(fill|stroke|stopColor|color|background|border|font)/i.exec(text)?.[0] ?? "value"
                classify(file, line, where, prop, text.trim().slice(0, 140), text)
            }
            // three.js hex ints
            if (!isCss && /0x[0-9a-fA-F]{6}\b/.test(text) && !/^\s*\/\//.test(text)) {
                for (const m of text.matchAll(/0x([0-9a-fA-F]{6})\b/g)) {
                    classify(file, line, where, "three color", `#${m[1]}`, text)
                }
            }
        })
    }
}

const count = { a: 0, b: 0, c: 0 }
for (const e of entries) count[e.cls]++
const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/`/g, "'")
const out: string[] = []
out.push(`# Theme inventory: ${args.title ?? ""}`, "")
out.push(
    "Every visual value in the frontend source (colors, gradients, shadows, radii, fonts, canvas/SVG colors), by file:line,",
    "grouped by component (CSS selector or the function it sits in). Classes:",
    "",
    "- **(a)** already reads a Desktop theme var (named), or an app var defined from them.",
    "- **(b)** hardcoded but should come from the theme: the proposed token follows the arrow (nearest Portal value).",
    "- **(c)** legitimately fixed: data, brand, image or video framing (reason given).",
    "",
    "`transparent`, `currentColor`, `inherit`, `0` and `none` are not listed. Generated by `scripts/theme_inventory.ts`",
    "(the (c) reasons and overrides are in `scripts/theme_fixed.json`). SDK code (a vendored `src/dim-app/`, dimos-react)",
    "reads the theme itself and is left out.",
    "",
)
if (args.intro) out.push(await Deno.readTextFile(args.intro), "")
if (args.sections) {
    out.push(
        "## theme-test.html sections",
        "",
        "`/apps/<name>/theme-test.html?section=<name>` shows one; no `section` shows all.",
        "",
    )
    for (const s of args.sections.split(",")) out.push(`- \`${s}\``)
    out.push("")
}
out.push(
    `## Counts`,
    "",
    `| class | entries |`,
    `|---|---|`,
    `| (a) theme var | ${count.a} |`,
    `| (b) should be theme | ${count.b} |`,
    `| (c) fixed | ${count.c} |`,
    `| total | ${entries.length} |`,
    "",
)
const byFile = Map.groupBy(entries, (e) => e.file)
for (const [file, list] of byFile) {
    out.push(`## ${file}`, "")
    for (const [where, group] of Map.groupBy(list, (e) => e.where)) {
        out.push(
            `### ${esc(where || "(top level)")}`,
            "",
            "| line | prop | value | class | token / proposal / reason |",
            "|---|---|---|---|---|",
        )
        for (const e of group) {
            out.push(`| ${e.line} | ${esc(e.prop)} | \`${esc(e.value.slice(0, 110))}\` | ${e.cls} | ${esc(e.note)} |`)
        }
        out.push("")
    }
}
out.push("## Counts", "", `(a) ${count.a} · (b) ${count.b} · (c) ${count.c} · total ${entries.length}`, "")
console.log(out.join("\n"))
console.error(JSON.stringify(count))
