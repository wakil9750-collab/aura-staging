# Mobile shell + payment fixes, and how to keep them after a rebuild

This repo holds the **built** app (Vite/TanStack output). There is no app source in
this repository or in `wakil9750-collab/aura-pos` (that repo has only config files,
no `src/`). So the two payment fixes below are applied to the built chunks and are
lost the moment a new build is pushed. Re-apply them with `patches/apply.py`.

## 1. PWA shell (added by hand to `index.html`)

After a rebuild, `index.html` must again carry, before `</head>`:

```html
<link rel="manifest" href="/aura-staging/manifest.webmanifest"/>
<meta name="theme-color" content="#292329"/>
<meta name="application-name" content="هجابي"/>
<link rel="apple-touch-icon" href="/aura-staging/icon-180.png"/>
<link rel="apple-touch-icon" sizes="192x192" href="/aura-staging/icon-192.png"/>
<meta name="apple-mobile-web-app-capable" content="yes"/>
<meta name="mobile-web-app-capable" content="yes"/>
<meta name="apple-mobile-web-app-title" content="هجابي"/>
<meta name="apple-mobile-web-app-status-bar-style" content="default"/>
<link rel="stylesheet" href="/aura-staging/pwa.css"/>
<script defer src="/aura-staging/pwa.js"></script>
```

`manifest.webmanifest`, `sw.js`, `pwa.js`, `pwa.css` and the icons are plain files
that a build does not touch. `sw.js` lists the two patched chunks in `PATCHED` so a
new build of them lands on the next load instead of waiting out the HTTP cache.

## 2. A bare "H" invoice prefix no longer blocks «إتمام الدفع»

`assets/payment-dialog-*.js`

- before: `K=!!m&&y.trim().replace(/^H/i,``).trim().length===0`
- after:  `K=!1`

and the receipt payload sends "no manual number" when only the prefix was typed:

- before: `manual:y.trim(),shippingCompany:`
- after:  `manual:y.trim().replace(/^H$/i,``),shippingCompany:`

Why: in shop mode the dialog opened with "H" already in the field and the line
«Starts with H. The serial is added automatically» under it, but the button stayed
disabled until something followed the H, with no message. The app numbers the order
itself, so the prefix alone now means "let the app number it".

## 3. A stock-out no longer leaves a phantom unpaid order

`assets/pos-*.js`, the `record_payment` error branch inside the sale handler:

- before: `if(o){v.error(`${z(`Payment did not go through`)}: ${_(o)}`),W(!1);return}`
- after:  the same place now recognises
  `Insufficient stock for <item> (available X, needed Y)`, shows
  `<item>: الكمية غير متوفرة — المتاح X` for 12 seconds, voids the order it just
  created with `set_order_status` (`cancelled`, reason `payment failed - no money taken`),
  and closes the payment sheet with the cart still in hand.

Why: the order is created before the payment is recorded. When the payment failed on
stock, the cashier got a raw English Postgres message that vanished in 4 seconds and a
confirmed, unpaid order stayed in the books.

## Applying

```bash
python3 patches/apply.py .        # from the repo root, after a build
```

It is idempotent: an already patched chunk is reported and skipped, and it refuses to
touch a chunk whose expected text is not found exactly once.
