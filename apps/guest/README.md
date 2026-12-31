# Soirely Guest

The guests' own app: optional, beside the guest web page, which stays the primary way in. A separate
React Native app from `apps/mobile`, which is the planner's, with its own name, icon and store
identifiers. Nothing is imported from `apps/mobile`, so either can change without the other.

It holds the approved design (epic 221885) on sample data. No API, sign-in, passkey, notification or
saved state is real yet, and its words are English only.

```sh
npm install                              # once, at the repository root
npm run ios --workspace @soirely/guest   # or android, or web
```

It runs on port 8091, so the planner's app can run beside it. **Your profile → All the drawn
screens** opens any board in the state it was drawn in; so does `/boards/<n>`. The code 306914 is
refused, any other six digits pass.

- `app/` the routes. One route, `[screen]`, draws every screen.
- `src/state/` what the app knows, as pure functions with their tests, and where it can go.
- `src/look/` the look, and the parts the screens share.
- `src/kit/` text, sheets, fields and the keyboard.
- `src/screens/` the screens.
