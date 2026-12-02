# Landing Page Designs

## Storefronts

- `modern/` — VOLT, a complete modern storefront.
- `creative/` — OTHER/FORM, a complete creative storefront.
- `luxury/` — Atelier No. 11, the original independent presentation.

Both storefronts use the same e-commerce layer: product details, color and size selectors, persistent bags, quantities, responsive secure checkout, and accessible modal controls. Prices are in EGP.

## Running locally

1. Copy `.env.example` to `.env` and add the Paymob test credentials.
2. Run `npm install` once, then `npm start`.
3. Visit `http://localhost:3000/modern/` or `http://localhost:3000/creative/`.

## Paymob security model

Payment intentions are created only by `server.js`; secret keys never reach the browser. The shopper is redirected to Paymob Unified Checkout for card and mobile-wallet entry. The return page remains in a pending state until the server receives and HMAC-verifies Paymob’s callback. A successful animation is shown only after that verified status.

Before going live, configure the callback URL in the Paymob dashboard to `https://your-domain/api/payments/webhook`, use live credentials, and replace the in-memory order store in `server.js` with the project’s production database.
