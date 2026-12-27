// tests/rigor/gateway-guard.test.ts — the monadic-call invariant.
//
// The guard (src/lib/gateway-guard.ts, exported PURE) is proven on a
// failing and a passing sample here, then applied to the real tree:
//   - G1: a whitelisted tool spawned by bare name (the shim recursion
//     shape) fails — e.g. `Bun.spawn(["herbstclient", ...])`.
//   - G2: a whitelisted resolveUtility + a direct spawn OUTSIDE the
//     gateway floor / hook transport fails.
//   - G3: hcRaw with a non-absolute first path fails (the shim guard:
//     the raw layer is absolute-only).
// The PASSING sample is the real src/ tree: 0 violations.

import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { scanGateway, type Violation } from "../../src/lib/gateway-guard";

function walk(dir: string): Array<Record<string, string>> {
    const out: Record<string, string> = {};
    const visit = (d: string) => {
        for (const e of readdirSync(d, { withFileTypes: true })) {
            const p = join(d, e.name);
            if (e.isDirectory()) visit(p);
            else if (e.name.endsWith(".ts")) out[p] = readFileSync(p, "utf8");
        }
    };
    visit(dir);
    return [out];
}

const SRC = join(import.meta.dir, "..", "..", "src");

describe("scanGateway — the failing samples", () => {
    test("G1: bare-name herbstclient spawn flags", () => {
        const v = scanGateway({
            "src/lib/evil.ts": `const r = Bun.spawn(["herbstclient", "attr", "clients"], {stdout:"ignore"});`,
        });
        expect(v).toHaveLength(1);
        expect(v[0].rule).toContain("G1");
        expect(v[0].text).toBe("herbstclient");
    });

    test("G2: whitelisted resolve + spawn outside the gateway flags", () => {
        const v = scanGateway({
            "src/lib/evil.ts": [
                `import { resolveUtility } from "./wm.js";`,
                `const bin = resolveUtility("herbstclient");`,
                `const p = Bun.spawn([bin, "attr", "clients"]);`,
            ].join("\n"),
        });
        expect(v).toHaveLength(1);
        expect(v[0].rule).toContain("G2");
    });

    test("G3: hcRaw with a bare (non-absolute) name flags", () => {
        const v = scanGateway({
            "src/lib/evil.ts": `await hcRaw("dunstctl", ["close-all"]);`,
        });
        expect(v).toHaveLength(1);
        expect(v[0].rule).toContain("G3");
        expect(v[0].text).toBe("dunstctl");
    });
});

describe("scanGateway — the passing sample", () => {
    test("the real src/ tree carries ZERO violations", () => {
        const tree = walk(SRC)[0];
        // sanity: the tree was actually walked
        expect(Object.keys(tree).length).toBeGreaterThan(20);
        const violations = scanGateway(tree);
        expect(violations).toEqual([]);
    });

    test("the gateway floor itself stays clean of bare-name spawns", () => {
        const wm = readFileSync(join(SRC, "lib", "wm.ts"), "utf8");
        expect(scanGateway({ "src/lib/wm.ts": wm })).toEqual([]);
    });
});
