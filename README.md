# SensalIQ

A Chrome Manifest V3 extension for hands-free control of a selected web page.

## Install

With Node 20 or newer, run `npm ci`, then `npm run build`. Open
`chrome://extensions`, enable Developer mode, choose **Load unpacked** and
select the resulting **dist** folder. The models are included. Run
`npm run models` only to refresh them from Google.

Open an HTTP(S) page and click the extension icon. Chrome 120+ opens the controller in its side panel. Numbers appear automatically. Try **Open practice page** first.
Keep the panel open while browsing. To follow switches to other websites,
enable **Follow tabs automatically** and grant the optional HTTP(S) permission.
Turn it off to revoke that permission. With single-tab access, click the extension
icon again on new sites. The panel reconnects on permitted page reloads.
Pause and Stop remain in effect when switching tabs.

## Camera setup

Press **Start camera**. If a setup tab opens, click **Request camera access**
and allow video for SensalIQ. The tab releases its test stream and the side
panel starts the preview. Use **Camera setup** to repeat the permission check.
If access is blocked, check Chrome’s camera settings and, on macOS, System
Settings → Privacy & Security → Camera → Google Chrome. The panel reports
camera access, playback and model initialization errors separately.

## Controls

- **Head** — Start the camera, allow access, press **Center pointer** and face
  the center of the page for three seconds. Start with sensitivity 8.5×. Increase it to 10–12× for less movement.
  Increase Steadiness to reduce tremor or lower it for faster fine adjustments.
  Set Eye adjustment to zero for head-only pointing. These sliders are saved locally. The red dot uses relative movement.
- **Blink** — Enable long blink clicks. Close both eyes for 0.6–1.6 seconds,
  then reopen to click. On a single-choice dropdown, click again on the option.
- **Finger** — Enable hand gestures. Enable **Finger pointer** to steer with your index finger. Otherwise, head and eye tracking continue while you use gestures.
  Point with the index finger, bring thumb and index together briefly, then
  separate them before another click. Keep the index steady as the thumb moves.
- **Scroll mode** — Center the pointer first. Switch on Scroll mode or say
  “scroll mode” with voice enabled. Nod slightly down or up, or move sideways.
  Hold to continue and return to neutral to stop. Increase the displacement
  for faster scrolling. The speed slider sets the maximum in pixels per second.
  Say “pointer mode”, switch the mode off or use an enabled long blink to exit
  without clicking. The pointer continues tracking during head scrolling. A thumb–middle pinch takes priority over nodding for scrolling.
- **Finger scrolling** — With hand gestures enabled, keep the index extended
  and gently touch your thumb to your middle finger. Move the joined fingertips
  down to scroll down, up to scroll up, or sideways. Hold to keep scrolling.
  Return to the starting position or separate them to stop. No snap is needed.
  Thumb and index remain the click gesture.
- **Edge scrolling** — Hold near an edge for half a second. Amber changes to green
  when scrolling starts. Move inward to stop. Along the right or bottom
  scrollbar area, move vertically or horizontally from your starting point
  to steer. These areas are virtual and work with hidden system scrollbars.
- **Voice** — Enable the microphone or type a command. Try “focus on 1 and
  enter Apple”, “focus on 2 and click”, “focus on 3 and select option
  Washington”, “scroll left”, “hide numbers” or “show numbers”. “Focus on 1
  and enter” waits up to 15 seconds for the next phrase. Say “cancel” to
  discard it. Entry replaces the field contents.
- **Escape** pauses page control. Resume in the controller. **Stop** or
  closing the controller releases camera and voice access.

## Privacy and limits

Video inference runs locally with bundled MediaPipe models. Chrome may send
speech to an online service. Avoid dictating secrets. Commands act immediately.
Only the selected page is controlled. Browser chrome, restricted pages, embedded
frames and closed shadow roots are outside its scope. Some websites require
trusted physical input. Lighting, posture and camera angle affect recognition.

## Verification

Run `npm test` for command, gesture, pointer, scrolling and DOM tests.
For a hardware check, use the practice page to enter text, toggle the checkbox,
choose a state, save and scroll in both axes. Check that a short blink and
a held pinch produce no repeated clicks, then press Escape and verify controls
are paused.
