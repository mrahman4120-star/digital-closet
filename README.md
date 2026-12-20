# Digital Closet: web app (for iPhone)

The same app as the Android version: closet, AI background removal, 3D try-on with an adjustable body,
built-in hijab styles and colours, outfits, and themes/lighting. It runs in Safari and installs to the
Home Screen. **Your photos and outfits are stored only on the phone** (IndexedDB). The website itself
contains no personal data.

## Put it on the iPhone

It needs to be served over **HTTPS** to install and work offline. The simplest free option:

1. Put the contents of this `web` folder in a GitHub repository and turn on **GitHub Pages**
   (Settings → Pages → Deploy from branch → `main`, folder `/` or `/web`).
2. On the iPhone, open the Pages address in **Safari**.
3. Tap **Share → Add to Home Screen**, then open Digital Closet from the Home Screen.
4. On first use the AI cut-out model (~44 MB) downloads once, then everything works offline.

Quick try without hosting (same Wi-Fi as this PC; no offline mode or Home Screen install):

```powershell
python -m http.server 8765 --bind 0.0.0.0 --directory "D:\Digital closet\web"
```
Then open `http://<this PC's IP>:8765` on the iPhone (find the IP with `ipconfig`).

## Using it

- **Closet:** 📷 Camera, 🖼️ Photos (several at once), or 📋 **Paste cut-out**. On iPhone you can
  touch and hold a garment in Photos (iOS "lift subject"), tap **Copy**, then Paste. Cut-outs
  that arrive already transparent skip background removal.
- **AI cut-out** runs on the phone (U²-Net "silueta" model, Apache-2.0, via ONNX Runtime Web).
  **Plain-background cut-out** is the no-model fallback.
- **Mix & Try:** tap items, drag to turn, pinch to zoom, double-tap to reset. **Fit** gives
  size / up-down / left-right sliders per item. **🧕 Hijab** gives 5 styles and 43 colours,
  plus any colour from the rainbow swatch.
- **⚙️ / Lighting:** app theme, accent colour, 3D backdrop, brightness, light direction and colour,
  plus **Save backup / Restore backup**. Safari may clear data for websites you haven't used in a
  while, and installing to the Home Screen avoids that. Make a backup now and then anyway.

## Files

| Path | What |
|---|---|
| `index.html`, `css/app.css` | Page and styles |
| `js/app.js` | UI: closet, editor, mix, outfits, body, settings |
| `js/body.js` | Body / garment / hijab geometry (port of the Android `Body3D.kt`, `TryOn.kt`) |
| `js/render3d.js` | three.js renderer (same shader as Android) |
| `js/imagetools.js` | Photo loading, cut-outs (AI + plain) |
| `js/store.js` | IndexedDB storage and backup |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and Home Screen install |
| `vendor/` | three.js 0.170 (MIT), ONNX Runtime Web 1.20.1 (MIT) |
| `models/silueta.onnx` | Background-removal model (Apache-2.0) |

Local test server for development: `.claude/launch.json` (`closet-web`, port 8765).
