# UI revision verification

Branch: `ui-improvements`. Group A is one local commit; Group B is one local commit. Nothing was pushed or deployed. No `.env` or `.env.local` file was edited or staged.

## Checks run

- Group A: frontend TypeScript check and production webpack build passed before its commit. No backend code changed in that group.
- Group B: frontend TypeScript check and production webpack build passed. 40 backend tests passed on disposable local `agorap2p_ui_test`, including the existing concurrency tests and new profile/image/privacy tests. Provider calls were mocked. The existing Python 3.9 LibreSSL warning remains.
- Both new migrations upgraded from an empty local test database, downgraded to the original revision on that test database, and upgraded again. Current local application DB also upgraded successfully. No remote database was used.
- Browser: 1280px marketplace layout/search alignment and 390px login, marketplace, sell, forum, and profile were inspected. Measured no document overflow on mobile login, sell, forum, profile, and the corrected open profile dropdown.
- Browser: seed account login, wanted creation via `/forum/new`, redirect with expanded post, editing/closing that post, profile bio save, read-only campus, owner Wanted tab including the closed post, navbar dropdown and logout, avatar initials, and auction creation were exercised.
- Browser: avatar file preview and missing-Cloudinary error were verified. The unsuccessful upload did not save an avatar.
- A browser-native confirmation blocked the automation connection during the bid check. It was replaced with an in-page modal. The final modal's cancel/confirm flow and remaining desktop/profile/transaction visual checks still need browser verification. This does not affect the passing backend bidding tests.
- No live Cloudinary upload/delete, Gemini, Resend, or deployed-service verification is claimed.

## Contrast

Ratios use WCAG relative luminance (sRGB). Normal text needs 4.5:1. Ratios below are rounded to two decimals.

| Foreground / background | Ratio |
| --- | ---: |
| Text / page background | 12.67:1 |
| Muted text / page background | 4.75:1 |
| Primary link / page background | 5.52:1 |
| Primary button text (page background) / primary | 5.52:1 |
| Surface text / primary-dark hover | 8.75:1 |
| Accent button text (surface) / derived accent-text `#9b4524` | 6.14:1 |
| Accent button text / derived accent-dark `#80391e` hover | 7.96:1 |
| Derived accent text / page background | 5.55:1 |
| Derived success text `#28633e` / page background | 6.17:1 |
| Derived warning text `#77500c` / page background | 6.18:1 |
| Error / page background | 4.92:1 |
| Primary-dark / primary-tint | 7.29:1 |
| Text / sold-status border background | 10.18:1 |

The exact accent, success, warning and star palette colors on surface measure **3.44**, **4.02**, **2.86**, and **2.10** respectively: they fail normal-text AA. They are retained for highlights/backgrounds/decorative stars, with darker text tokens or readable numeric ratings beside them. This is a text-contrast check, not a full accessibility audit. Thin decorative borders retain the supplied border color.

## Manual browser checks

Run each row at **1280 × 900** and **390 × 844** using browser responsive mode. Scroll the full page and confirm there is no horizontal page scrolling. Use only local seed accounts/data. For each interactive control, also use Tab/Shift+Tab and Enter/Space to check focus and keyboard operation.

| Item | Steps and expected result |
| --- | --- |
| 0. Palette | Visit marketplace, login, sell, forum and profile. Check teal actions/links, warm page/surface colors, gold stars with rating text, orange auction/wanted highlights. Tab to inputs and links for visible teal focus rings. |
| 1. Logo | Check navbar alignment/blending and browser tab icon. Open `/icon.png`, `/apple-icon.png`, `/favicon.ico`; inspect 512px, 180px, and ICO 16/32/48 assets. Original `public/logo-original.png` must be unchanged. |
| 2. Search | Check header search is horizontally centered. Search an existing title; matching listings and counts update. At mobile width all navigation remains visible. |
| 3. Login | Open `/login`; Register, Password recovery and Resend verification are separate touch-friendly rows. Follow each link and return. |
| 4–5. Listing text | Open a listing; compare the larger title/description/details and the 32px gap before Condition / Category / Pickup note. |
| 6. Inline validation | Submit an empty sell form. Errors appear beside the required fields and focus moves to the first invalid input. Fill fields and submit. Try an expired auction deadline: the API must still reject it; form-level server errors remain near submission. |
| 7. Bid confirmation | As a different verified seed user, open a live auction, enter an eligible bid and press Place bid. Cancel: ranking unchanged. Repeat and Confirm bid: success feedback, new highest bid and ranking. Repeat below minimum: specific backend error; no new bid. |
| 8. Profile menu | Hover Profile on desktop; menu appears. Click/tap at mobile width; View profile and Logout are fully inside the viewport. Escape/outside click closes the menu. Logout returns to login. |
| 9. Wanted creation | Buyer forum → Post wanted item opens `/forum/new`. Fill fields and Post; URL becomes `/forum?post=<id>` and matching details are expanded. |
| 10. Post controls | New sell/wanted forms have Post and no status selector. Open an owned wanted post → Edit; Status offers Open/Closed. Close and save; it disappears from the public open feed and remains under the owner's Wanted tab. |
| 11. Seller identity | Cards/detail header show linked display name, @username and rating/count, or New seller. Condition/campus stay separate. Follow seller link. |
| 12. Hover/focus | Hover links, buttons and cards; check darker text/buttons, tinted navigation and subtle card border/shadow. Keyboard-focus each control; touch interactions must work without hover. |
| 13. States/layout | Search for an unmatched phrase; use the next-action link. With a slow local connection, observe loading/submitting feedback. Check Available, Pending acceptance, Sold and Completed status styles. Confirm image crops fill their aspect ratios when photos are configured. |
| 14. Profile | Owner Profile → Edit profile: change display name/bio/contact, save and reload. Campus is read-only. Test a 500-character bio and reject longer payloads through API tests. Tabs show listings, wanted posts (including closed), private transactions and reviews. Public profile has no Transactions tab or edit controls. Profile listing cards omit repeated seller identity. |
| 14. Avatar | With Cloudinary configured server-side, select a public test image; preview appears. Save, reload, replace, then remove it. Without credentials, verify a helpful upload error and no fake saved photo. Check the public-photo warning. |
| 15. Wanted pictures | With Cloudinary configured, add reference pictures on `/forum/new`, publish, inspect feed/full image links; edit to remove/add and save. Only the owner can change them. Unverified users cannot upload. |
| 16. Identities | With an avatar saved, inspect card/detail seller, bid ranking/history, exact-username buyer match (name/username/rating and Select this buyer), transaction list/detail parties, review author, wanted owner and navbar. Remove avatar to confirm initials fallback. None of these public identities includes login email. |

For a transaction check, use seller and buyer seed accounts in separate browser sessions: choose an available negotiable listing → exact username lookup → enter agreed price → Select this buyer → buyer accepts → both confirm → review. Verify transaction links/avatars and completed counts. Auction selection after expiry follows the same transaction flow and uses the recorded bid price; the backend suite tests those rules.
