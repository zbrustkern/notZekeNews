# Aria piano studio

[Open Aria](https://notzeke-aria.web.app/) · [Link your NotZeke account](https://notzeke.com/aria)

![Practice at 1024 × 768 in desktop Chrome](docs/ipad-preview.png)

## Blue Hour on staging

[Open the iPad guide](https://notzeke-aria--staging-mnlmcdvj.web.app/ipad-guide.html) for a five-minute chord study and a separate hardware and offline check. The two guest previews have independent histories. Export on the site where you practiced.

Choose **Library → Blue Hour**. Play the chords at your own pace in C, F, G or B♭. **Shapes** offers one voicing. **Reading view** temporarily hides the banner and keyboard. Listen adds the melody, which is ungraded. Triads need all three chord tones. Seventh chords need the third and seventh. Play between C2 and C5. Reattack the last chord.

The first chart edition and rubric live in `src/lead.ts`. Keep the original edition available for replay when either changes. Each settled group stores its pitches, pedal state and the number of attacks received so far. A missing tone prompts the player to finish the shape. Wrong notes count as retries. A take records one hit per accepted change. A linked profile keeps its catalog title, and the exercise stays local.

## First five minutes at a piano

Aria is a public Firebase Hosting site. Use the link above or scan the code on the iPad. No sign-in or developer account is needed. Use the same browser each time for history.

![Scan to open Aria](docs/ipad-qr.png)

1. Install [MIDIWeb Browser](https://apps.apple.com/us/app/midiweb-browser/id6757226617) on iPadOS 17.6 or later. Power the piano and connect its USB TO HOST port to the iPad with a data cable. A USB-B piano and USB-C iPad typically take one USB-B to USB-C data cable. A Lightning iPad needs a compatible camera adapter. A piano with only five-pin MIDI OUT needs a USB MIDI interface. See [StepWise Piano's connection guide](https://stepwisepiano.app/en/guide/connect-ipad).
2. In iPad Safari, open Aria and tap **Connect MIDI → Open in MIDIWeb**. If iPadOS blocks the handoff, paste the HTTPS URL directly in MIDIWeb. In desktop Chrome or Edge, open Aria directly. The on-screen keys work in Safari.
3. In MIDIWeb, tap **Connect MIDI → Allow MIDI access** and grant permission. Select the physical input. Press middle C and look for **Received C4**. Setup notes never count toward a take. A virtual port name alone proves nothing.
4. Return to practice. In **Stillwater**, try C3 and E4 together, then G4. In Follow mode you can play chord tones separately. Try a wrong note, then correct it. Use **Listen** for a synthesized preview and the circular arrow to reset. Keep the piano's sound on. Aria sends no MIDI back to it.
5. For a short timing test, open **Library → Ode to Joy**, select **Right** and **In tempo**, and tap measure 8. Press **Start**, wait four clicks, play D4 on beat 1, C4 halfway between beats 2 and 3, then C4 on beat 3. Repeat once deliberately missing a note. Compare both takes in History. Selecting a measure or stopping starts fresh from that point.
6. For full screen, bookmark the page in MIDIWeb with **Open Site as App**. For an iPad icon, open **Connect MIDI → Make an iPad Home Screen shortcut**. Copy the [MIDIWeb launch link](https://midiweb.app/developers/), create an Apple Shortcut with URL and Open URLs actions, then [add it to the Home Screen](https://support.apple.com/guide/shortcuts/add-a-shortcut-to-the-home-screen-apd735880972/ios). A plain Safari icon still has Safari's MIDI limitations.

If no port appears, verify the data cable and piano MIDI mode. Try a powered hub if the iPad reports inadequate power. Reopen MIDIWeb and reselect the input. If all strikes sound delayed, use wired monitoring and note the device and cable before changing timing thresholds.

## Back up and restore practice

Open **History → Export** and save the JSON file to a private location. To bring the takes back, choose **Import**, review the new and duplicate counts, then tap **Restore**. If the browser cannot open Files, use **Copy or paste backup** and save the text privately. Shared clipboards may copy data to other devices. The backup contains practice data only. It excludes profile settings and device credentials.

History belongs to this browser and site. **Recorded** takes preserve the result at the time of play. **Reconstructed** takes use the archived original score and grader. Stopped and interrupted takes are labeled separately. Export any unsaved takes before closing the page if storage is full. Test a restore in a separate browser before clearing anything. Clearing history removes both generations of local records.

The original scores and grader live in `src/v1/`. Treat those modules as immutable. Add future editions under a new revision, update the active entry points and retain the old readers.

## Optional profile

Open [NotZeke](https://notzeke.com/aria) in Safari or a desktop browser. Sign in with Google through your existing NotZeke account, then select **Create a link code**. In Aria open **Profile**, paste the code within five minutes, and choose **Link profile**. Do not share the code. A second code replaces the first. Each linked browser has access to your Aria profile for seven days.

Set up the piece, hands, mode, tempo, fingering and keyboard controls. Enter a display name, choose a practice goal and press **Save profile** to remember that setup. A linked browser restores saved settings when it opens Aria. If you start playing before the request finishes, use **Restore saved setup** when ready. Changing controls during practice leaves the saved setup alone until you save again. An outdated window must reload before overwriting newer settings.

**Disconnect this device** signs this browser out of Aria. To invalidate all Aria devices, select **Manage linked devices** on the NotZeke pairing page. Performances stay in local browser History, including after disconnect. Clear History separately on a shared iPad. History from a different host such as the original preview remains on that host.

## Instrument checks

Record the iPad model, iPadOS and MIDIWeb versions, keyboard model, connection, and audio route. Test permission denial and recovery, a 20-note sequence, repeated keys, simultaneous chord tones, unplug and replug, rotation, and a full timed take. Check whether the count-in stays in sync over a minute. Note missed or duplicated strikes. Compare the completion report with History after a reload.

## Development

Run from the repository root with Node 20+ and npm.

```sh
cd piano
npm ci
npm test
npm run build
npm run preview -- --host 127.0.0.1
```

In a second terminal with Google Chrome installed, run the following from the repository root.

```sh
node piano/checks/smoke.cjs
node piano/checks/history.cjs http://127.0.0.1:4173/
node piano/checks/lead.cjs http://127.0.0.1:4173/
node piano/checks/smoke.cjs https://notzeke-aria.web.app/
```

The smoke test uses an ephemeral browser profile, synthetic Web MIDI input, touch emulation, and screenshots in /private/tmp. The app uses the Web MIDI API directly and requests access only on a button press. Over a LAN, a plain HTTP address generally lacks the secure context needed for Web MIDI. Use an HTTPS preview.

### Staging

From `piano/` build the staging branch and use a Firebase Hosting preview channel. It has its own storage origin and runs as a guest. Use the URL printed by the CLI for both browser checks. No profile authorization changes are required.

```sh
npm test
npm run build
firebase hosting:channel:deploy staging --expires 30d --no-authorized-domains --project notzeke-prod --config firebase.json --non-interactive
```

### Deployment

The client lives on the aria branch in the piano directory of notZekeNews. GitHub Actions tests the client and builds it. Release from a clean checkout of that branch using the Firebase CLI with an authorized project account. The nested configuration publishes only dist to notzeke-aria. The news application has its own root deployment configuration.

```sh
cd piano
npm ci
npm test
npm run build
firebase deploy --project notzeke-prod --only hosting --config firebase.json --non-interactive
```

The shared account backend deploys separately from the [NotZeke repository](https://github.com/zbrustkern/notzeke) through Firebase App Hosting. Aria calls https://notzeke.com/api/aria with a revocable device key stored in this browser. Only the registered origin can read cross-origin API responses. The account page and code issuer live on notzeke.com. Guest practice requires no profile request. New pieces require a matching update to the backend profile validator. No API keys or Firebase credentials belong in this client.

For the browser profile test, start the account repository's demo Auth and Firestore emulators and its local Next server with emulator.env.example on port 3100. Serve the piano preview on port 4173. Run `node piano/checks/profile.cjs` from this repository root. This uses a synthetic Google identity in the emulator and checks device pairing, save, restore, disconnect and single use. Use localhost for both origins. Production accepts only the registered hostnames.

## Checking the piano connection

In **Connect MIDI**, select the piano and play a test key. Aria remembers the verified input locally. Ambiguous or virtual inputs require an explicit choice. If your keyboard sends a layered voice, try just one channel. Keep **All channels** for split keyboards. Input diagnostics separates raw attacks, accepted attacks, note-offs, zero-velocity releases and sustain. The test key and setup notes stay out of the grade.

A detected disconnect, loss of focus, hidden page or failed timed audio stops the take. Check the input, press a test key and restart from the displayed measure. In tempo gives a fresh count-in. History labels interrupted attempts and preserves their partial counts. New backups include local input details for the attempt, with channel, event bytes and timestamps for up to 10,000 relevant messages per take. Device names stay out of backups.

## Offline feasibility preview

Only the dedicated offline build on a separate guest preview or localhost registers a worker. Normal staging and live builds do not install it. Run from the piano directory.

```sh
npm run build:offline
node checks/offline-update.cjs
npm run preview -- --host 127.0.0.1 --port 4197
```

In another terminal run `node checks/offline.cjs` for two cold browser launches and file recovery using synthetic test data. Run `node checks/instrument.cjs` for instrument lifecycle tests. Each accepts a preview URL. Rebuild with `npm run build` before deploying the normal staging channel.

On iPad, open the offline preview while online. Wait for the cached file count, bookmark the exact address, fully close MIDIWeb, disable network access and reopen the bookmark twice. Check an actual key, Listen, reload and a disposable backup in Files. Importing the same backup should report zero new takes. Keep existing history intact. Cold launch, USB input, audio and recovery are independent observations. If cold launch fails, continue using MIDIWeb with online launch and local backups.
