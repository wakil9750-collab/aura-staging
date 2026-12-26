#!/usr/bin/env python3
"""Re-apply the mobile shell's payment fixes to a freshly built bundle.

Usage:  python3 patches/apply.py <repo-root>
Idempotent. Refuses a chunk whose expected text is not found exactly once.
"""
import glob
import os
import sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
ASSETS = os.path.join(ROOT, "assets")

# (glob, [(before, after, already_marker)])
PATCHES = [
    (
        "payment-dialog-*.js",
        [
            (
                "K=!!m&&y.trim().replace(/^H/i,``).trim().length===0",
                "K=!1",
                "K=!1",
            ),
            (
                "manual:y.trim(),shippingCompany:",
                "manual:y.trim().replace(/^H$/i,``),shippingCompany:",
                "manual:y.trim().replace(/^H$/i,``),shippingCompany:",
            ),
        ],
    ),
    (
        "pos-*.js",
        [
            (
                "let{error:o}=await c.rpc(`record_payment`,{p_order:r,p_payments:e});"
                "if(o){v.error(`${z(`Payment did not go through`)}: ${_(o)}`),W(!1);return}",
                "let{error:o}=await c.rpc(`record_payment`,{p_order:r,p_payments:e});"
                "if(o){let m=String(o.message||o.details||o.hint||'');"
                "let st=m.match(/Insufficient stock for (.+?) \\(available ([\\d.]+), needed ([\\d.]+)\\)/i);"
                "if(st){v.error(`${st[1]}: الكمية غير متوفرة — المتاح ${Number(st[2])}`,{duration:12000})}"
                "else{v.error(`${z(`Payment did not go through`)}: ${_(o)}`,{duration:10000})}"
                "try{await c.rpc(`set_order_status`,{p_order:r,p_status:`cancelled`,p_reason:`payment failed - no money taken`})}catch(_e){}"
                "W(!1);return}",
                "الكمية غير متوفرة",
            ),
        ],
    ),
]


def main():
    if not os.path.isdir(ASSETS):
        sys.exit("no assets/ under %s" % ROOT)
    failures = 0
    for pattern, edits in PATCHES:
        files = sorted(glob.glob(os.path.join(ASSETS, pattern)))
        if not files:
            print("MISSING %s" % pattern)
            failures += 1
            continue
        for path in files:
            text = open(path, encoding="utf-8").read()
            original = text
            for before, after, marker in edits:
                if marker in text:
                    print("already patched: %s" % os.path.basename(path))
                    break
                count = text.count(before)
                if count != 1:
                    print("REFUSED %s: expected text found %d times" % (os.path.basename(path), count))
                    failures += 1
                    break
                text = text.replace(before, after)
            if text != original:
                open(path, "w", encoding="utf-8").write(text)
                print("patched: %s" % os.path.basename(path))
    print("done with %d problem(s)" % failures)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
