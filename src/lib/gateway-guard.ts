// src/lib/gateway-guard.ts — the STATIC gateway guard (the
// rigorize-style scan, exported pure so the test proves a failing
// sample and the passing tree without touching sources).
//
// The invariant: every herbstclient/herbstutil/herbctl invocation is a
// monadic statement through src/lib/wm.ts's gateway (statement()/fire()/
// hc()/hcRaw-absolute). Whitelisted tools are never spawned by bare
// name (the shim-recursion shape), and the raw spawn layer is only
// touched inside the gateway floor and the hook-transport child.

/** The closed whitelist — mirrors hlwmlib's HcTool union. */
export const WHITELIST = ["herbstclient", "herbstutil", "herbctl"] as const;

/** Files allowed to resolve + spawn WHITELISTED tools directly
 *  (the gateway floor and the hook-transport stream child). */
const GATEWAY_ALLOW = new Set([
    "src/lib/wm.ts",
    "src/lib/resources/hooks.ts",
]);

const SPAWN_PATTERNS = [
    /\bBun\.spawn(Sync)?\b/,
    /\bexecFile(Sync)?\b/,
    /\bexecSync\b/,
    /\bnodeSpawn\b/,
];

/** Scan a virtual tree (filename → content) for gateway violations. */
export function scanGateway(files: Record<string, string>): Violation[] {
    const violations: Violation[] = [];
    for (const [file, content] of Object.entries(files)) {
        const lines = content.split("\n");
        // the resolve → var → spawn link: names assigned from a
        // WHITELISTED resolveUtility("...") in this file
        const resolved = new Map<string, string>();
        if (!GATEWAY_ALLOW.has(file)) {
            for (const l of lines) {
                const m = l.match(
                    /(?:const|let|var)\s+(\w+)\s*=\s*resolveUtility\(\s*["'](herbstclient|herbstutil|herbctl)["']/,
                );
                if (m) resolved.set(m[1], m[2]);
            }
        }
        lines.forEach((line, i) => {
            const n = i + 1;
            // G1 — a whitelisted tool spawned by BARE NAME
            for (const p of SPAWN_PATTERNS) {
                const m = line.match(p);
                if (!m) continue;
                const rest = line.slice((m.index ?? 0) + m[0].length);
                const lit = rest.match(/\[\s*["']([^"']*)["']/);                if (!lit) break;
                if (lit[1].startsWith("/")) break;
                const head = lit[1];
                if ((WHITELIST as readonly string[]).includes(head)) {
                    violations.push({ file, line: n, rule: "G1 bare-name spawn",
                        text: head });
                }
                // non-whitelisted: the spawn is out of the statement
                // surface legally (dunstctl, rofi, ...) — only the
                // shim guard (G3) needs it absolute, and G3 scans for
                // hcRaw bare names separately
                break;
            }
            // G2 — a whitelisted-resolved VARIABLE fed straight into a
            // spawn OUTSIDE the gateway (the resolve → var → spawn link)
            for (const p of SPAWN_PATTERNS) {
                const m = line.match(p);
                if (!m) continue;
                const rest = line.slice((m.index ?? 0) + m[0].length);
                const ident = rest.match(/\[\s*([A-Za-z_$][\w$]*)\s*,/);
                if (!ident) break;
                const tool = resolved.get(ident[1]);
                if (tool) {
                    violations.push({ file, line: n, rule: "G2 resolve+spawn outside the gateway",
                        text: `${ident[1]} (${tool})` });
                }
                break;
            }
            // G3 — hcRaw with a NON-absolute path (the shim guard: the
            // raw layer is absolute-only; a bare name bypasses it)
            const raw = line.match(/\bhcRaw\(\s*["']([A-Za-z0-9_.+-]+)["']/);
            if (raw) {
                violations.push({ file, line: n, rule: "G3 hcRaw bare name", text: raw[1] });
            }
        });
    }
    return violations;
}

export interface Violation {
    file: string;
    line: number;
    rule: string;
    text: string;
}
