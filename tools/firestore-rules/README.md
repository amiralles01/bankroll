# Firestore rules

`firestore.rules` (repo root) is the recommended rule set for Bankroll: each signed-in Google account with a verified email can only read and write its own folder `users/<email with @ and . turned into _>/…` (main data, archive parts, claims bot). Everything else is closed to the app. GitHub Actions use the admin key, which is not limited by rules.

The file is **not deployed automatically**: paste it in Firebase console → Firestore Database → Rules → Publish.

Test against the emulator (needs Java):

```
npm i firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10
echo '{"firestore":{"rules":"firestore.rules"},"emulators":{"firestore":{"port":8085}}}' > firebase.json
npx firebase emulators:exec --only firestore --project demo-rules "node tools/firestore-rules/test.mjs"
```
