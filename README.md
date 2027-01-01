# anyto3d

A standalone image-to-3D studio for a single stationary subject. The example library opens with a Bengal tiger. Upload a ZIP, add six images, or drag a 3 × 2 sheet onto the studio to start your own model. Nothing needs to be uploaded to a server.

![Nine examples reconstructed from six views in anyto3d](validation/anyto3d.jpg)

## Start from GitHub

Install Node.js 22 or 24 with npm, then run these commands in a terminal.

```sh
git clone https://github.com/NamanSoni78/anyto3d.git
cd anyto3d
npm ci
npm run model
npm run build
```

Open **dist/index.html** or run `python3 Start-anyto3d.py`. The two pinned model files are included in Git. `npm run model` verifies their checksums. The build creates full and Lite editions. Run `npm test` to check the reconstruction pipeline.

## Deploy to Vercel

Import the repository with the repository root as the project directory. The checked-in `vercel.json` runs `npm run build:web` and serves `dist/web/index.html` at `/`. This is a static HTML deployment. It includes AI cutout and AI surface detail. Each tool downloads its model from this deployment on first use and shares the WebAssembly runtime. The startup tiger is embedded and the other example ZIPs load on demand. User uploads and reconstruction stay in the browser.

To preview locally, run `npm ci`, `npm run build:web` and `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/web`. Visit http://127.0.0.1:8000/. For a single-file offline copy or the optional neural tools, follow the GitHub build steps above.

## Open the studio from a prebuilt package

1. Unzip the project first. Open **dist/index.html** in a recent desktop browser with WebGL 2 and hardware acceleration. The separate **anyto3d.html** download is the same file.
2. If local HTML or workers are blocked, start **Start-anyto3d.py** with Python 3. Run `py Start-anyto3d.py` on Windows or `python3 Start-anyto3d.py` on macOS and Linux. It opens a local browser address on this computer. Leave the terminal open until you finish. Add `--lite` for the smaller edition. No build, model download or account is required for the included release files.
3. **dist/lite.html** has the same mesh, texture, editing, measured depth and wildlife features. It omits both neural networks. Use it on smaller devices.

The main studio runs in the browser. **Project → Original Image to 3D** opens the original Image to 3D tool extracted from Mech3D-Focus.zip. The build adapts its startup for six-view transfer with orthographic projection, Fine detail and depth carving initially off. Export your work there before returning. That older tool's optional neural features can download third-party models. The untouched extraction is in original/Image-to-3D.html. Body Studio is excluded.

## What's new in 3.3

- **Check views** compares the three pairs of opposite outlines, flags cropped or small subjects and offers rotations or reflections when a single orientation is clearly better. Review the previews before accepting a change. A symmetric outline can hide a wrong orientation.
- **Auto detect** can fit parallel round parts, such as boot shafts or binocular barrels, while retaining their gaps. It softens corners on irregular silhouettes with support from multiple views and looks for flat bases to keep. Try **Preserve edges** for machined parts and rectangular walls. It keeps the silhouette intersection and sharpens shading on planar faces.
- Edge cleanup reduces white or colored fringes in opaque photos. At Standard and Fine detail the studio compares projected patches across neighboring cameras to reduce double lines. Use consistent lighting, especially on reflective surfaces.
- **Texture coverage** is the scan icon in the right toolbar after a blended build. Green indicates direct views, amber indicates grazing angles and red marks areas where color is mostly estimated. Orbit the model and check the inner legs, recessed surfaces and undersides. This is a visibility estimate. It cannot tell whether a feature is anatomically accurate.
- **Finish** adds separate shadow and highlight adjustments. **Lighting and backdrop** lets you rotate three local HDR panoramas or return to Neutral. The preview lighting and coverage display stay out of the exported GLB. The material settings and color adjustments travel with the file.
- Save an editable **.anyto3d** project or reopen an earlier **.mech3d** file. To generate a six-view pack with an image assistant, use [3D.md](3D.md) or the **AI prompt** button. The assistant needs image and file creation tools.

[See the 30-object comparison and reproduction steps](VALIDATION.md).

## Color and surface finish

Open **Examples** and try the floral jug, clock, watering can, movie camera, croissant, conch or cake. These are six transparent color renders per subject, made from [Poly Haven CC0 objects](validation/credits.md). The studio reconstructs from the images alone.

1. Start with **Auto detect** and check the silhouette from diagonal angles. When a real jug needs an open chamber, choose **Open bowl, jug or vase** and build again. The underside, rim and interior are ambiguous from silhouettes. The open preset infers the cavity, with wall thickness under Advanced settings. Auto keeps the center solid.
2. Use the sliders icon beside Reconstruction for color matching, material maps and extra detail. Matching estimates relative corrections where adjacent views overlap. Turn it off if different sides have intentionally different colors. **Fine** normally packs into at most 3072 × 3072. Extra detail raises the upper limit to 4096 × 4096. It cannot restore missing detail in a small input. Images are scaled to a maximum edge of 1600 pixels before processing. High detail can require substantial graphics memory.
3. After a blended build, click **Finish**. Compare **Base color** and **Studio light**. Exposure, saturation, warmth, contrast, shadows and highlights are always applied to the original bake. Choose Matte, Glazed or Metal to set roughness and metallic together, or tune them individually. Use less relief on painted markings. **Reset all** restores the default finish. **Done** returns to the source panel. Saving a project retains these controls. Rebuilding may take a while.
4. **Export model → GLB** embeds lossless PNG textures, UVs, tangents for normal mapping and the adjusted material. **Texture ZIP** includes the PNGs in matching GLB image orientation and Material.json with the multiplier values. BaseColor uses sRGB. Normal is tangent-space data. ORM uses red for occlusion, green for roughness and blue for the metallic multiplier. Import Normal and ORM as linear data. Baked shadows are separate from base color. Surface relief and roughness come from bounded contrast estimates. Metalness is a global setting. Environment reflections belong to the studio lighting and will depend on the lighting in your target viewer.
5. Direct projection and voxel mode retain their own textures. Finish and Texture ZIP require a blended atlas. When material maps are off, the texture pack contains base color and settings only.

## Try more examples

Open **Examples** in the left column. Select the zebra, guardian angel, cedar villa, triumphal arch or voxel ranger. The download icon on a card gives you the input ZIP. To recreate any of these five models, choose **Upload ZIP** and load that file without extracting it. The studio estimates the mode from the masks. Change **Shape** manually if a suggestion is wrong.

Use **Compare** beside Wireframe to inspect each input against an orthographic projection of the model. Choose **Solid** to see the form beneath the texture, then drag the orange line. The source view is cropped to its mask and scaled to the model's proportions. Switch to **Auto rotate** in the viewport to inspect angles between photos.

### Block character skins

Choose **Project → Import character skin**. Open your own 64 × 64 PNG skin and choose **Classic · 4 px** or **Slim · 3 px** for the arm width. A legacy 64 × 32 layout uses mirrored limbs. Power-of-two multiples up to 1024 pixels wide also work. Try samples/Ranger-skin.png or draw over a copy. A standard 64-pixel skin can be dropped onto the studio. Use the regular photo button if it is a small image of another kind.

The studio flattens the second clothing layer onto the base and creates six editable projections. It exports one static surface. Hidden faces can reuse colors from the visible sides. Use the original skin file to edit the source layout. The included voxel ranger is an original character. No commercial skin is bundled.

## Make an input pack

**AI prompt** lets you copy or download [3D.md](3D.md). Give it to an AI with image generation, code and file tools. It asks what you want, generates six views, makes a matching depth image from each reference and packages them in a ZIP. For example, answer “a red city bicycle in a full side profile”. Inspect the resulting pictures for consistency. The studio also accepts a landscape contact sheet with Front, Back, Right in the first row and Left, Top, Bottom below.

For your own photos, keep the pose, framing, lighting and lens consistent. Step back and zoom in, keep every part in frame and use soft light. Transparent PNGs are ideal. A moving animal will rarely hold the exact same pose across six photographs. Use matched references or synchronized cameras. Do not try to position yourself beneath a live animal.

| Filename | How to orient the camera | Standing animal |
| --- | --- | --- |
| Front.png | Choose the widest profile | Nose pointing right |
| Back.png | Opposite profile, upright | Nose pointing left |
| Left.png | From your left as you face Front | Rear view |
| Right.png | From your right as you face Front | Face straight on |
| Top.png | Front along the bottom edge | Spine up, nose right |
| Bottom.png | Front along the top edge | Paws visible, nose right |

Choose **Upload ZIP** for one pack, or **Images** for six loose pictures. Clean named packs build immediately. Unnamed images can get suggested pairs based on mirrored outlines, proportions and shared edge colors. Symmetric objects and ambiguous markings can swap directions. Confirm the assignments and correct any swaps. Click a source card to rotate, flip, replace or repair its mask. Purple means excluded. The full build offers offline **AI cutout** on review and in the editor. Use **Guided cut**, **Erase** and **Restore** to correct difficult edges. Clear shadows, background inside holes and detached pixels.

### Six views plus six maps

Open **Examples → Red supercar** to try [a 12-image ZIP](samples/Supercar.zip). The synthetic example uses a single 3D source and simulated errors in its relative depths. **Upload ZIP** accepts these layouts.

- Six color images alone work as before.
- For independent estimates add `Front.gradient.png` and the five other matching names. Each is grayscale, 0 outside, 1–255 on the subject, white nearest. Match the original canvas and pose. A foreground overlap below 85% fails validation.
- For measured first-hit depths use six `.depth.png` files instead. Follow [3D.md](3D.md) for the scale. Use Auto for calibrated fusion.

**Gradient depth** starts on for relative packs. The importer fits each map to the initial volume independently. It ignores weakly correlated maps and requires four supported views spanning at least two axes. Relief is inward only, limited by local thickness and faded near edges. The switch reports accepted views. Disable it and rebuild to compare. Advanced settings let you adjust depth strength or flip polarity for dark-near inputs while keeping 0 as background. **Depth ZIP** preserves the source maps. Save the project to retain settings too. Estimated maps can miss recesses or turn reflections into dents. They cannot establish unseen geometry.

## Choose the right reconstruction

| Shape or control | Best use |
| --- | --- |
| Auto detect | Most products, vehicles, structures, round profiles and furniture. Also uses measured maps when present. |
| Wildlife · four legs | Standing, right-facing quadrupeds. Tracks the trunk, paws or hooves, limbs, tail and ears. Tries to align visible eyes and muzzle across cameras. Uses a supplied section guide when present. Falls back to organic sections when the stance is ambiguous. |
| Animal · organic | Other poses, rounded animals and irregular forms. |
| House or monument | Keeps walls straight, preserves through-arches and recesses large dark rectangular patches. Inspect the result in Solid. Dark paint may be mistaken for a window. Exteriors only. |
| Winged figure | Estimates a central body and two raised wings from the side and plan views. Works best with an upright, centered figure, a gap beside the head, and a narrower lower body. Surface contrast supplies shallow sculptural relief. |
| Vehicle · cars and trucks | Fits two or three axles, wheel wells, body panels and different finishes for paint and tires. Try this for dark rims. Show the entire side against clear ground. |
| Voxel blocks | Reconstructs a 32, 64 or 96 cell grid with square corners, merged faces and unblended textures. Choose 32 for standard block characters. No automatic fur or depth prediction in this mode. |
| Sculpture · vertical | Statues and shapes with an upright curved center and distinct side details. |
| Open bowl, jug or vase | Infers a hollow, upright chamber. Set wall thickness under Advanced settings. Use an ordinary rounded profile for a closed jar. |
| Preserve edges | A plain silhouette intersection for rectilinear objects and openings. |
| Rounded axes | Force elliptical cross sections along a chosen axis. |
| AI surface detail | Adds limited relief using Depth Anything V2 Small locally. Try it on shallow recesses. Compare with it off. Predicted depth is relative and can mistake shadows for geometry. |
| Carve depth | Paint a recess as a fraction of the available thickness on a given view. Restore clears strokes. |

**Draft**, **Standard**, **Fine** and **Ultra** use 88, 160, 240 and 320 cells on the longest axis. Ultra supports 128-cell block builds. On blended meshes it enables up to 4096-pixel atlases with bounded bicubic filtering. Fine enables extra texture detail for uploads when the browser reports at least 8 GB device memory. AI depth uses a target of 336 pixels on Draft and Standard, 420 on Fine and 518 on Ultra. Larger grids and textures can require substantial memory. Try Fine or Standard if a build exceeds the device limits. Start with Draft, inspect Solid, then use Fine for delivery. Under Advanced settings set known proportions, allow a two-cell alignment tolerance, adjust AI strength or select a short or shaggy coat. Turning off blending uses a simpler six-tile projection. Very thin spokes, chains and whiskers are especially sensitive to resolution. Fine with AI can use substantial memory and CPU.

## Inspect and export

- Drag to orbit, right-drag to pan, scroll to zoom. Inspect the face, rear, underside and diagonal angles. The footer fit score measures the six input outlines against the unsmoothed volume. It cannot measure unseen surfaces.
- **GLB** carries color, UVs and optional geometry for the coat and whiskers. **OBJ** has surface geometry and UVs. **STL** has surface geometry only. **PNG** saves a transparent view. Set the longest body dimension in millimeters in the Export menu. GLB and OBJ use meters, STL uses millimeters. Fur and whiskers may extend slightly beyond the body. The default length is 100 mm. Check printability separately.
- **Save project** preserves images, masks, measured maps, manual carving, guides, scale and settings. **Six-view ZIP** exports only six cutouts. The example download in the library preserves the original pack including any guide or depth maps.
- **Import 3D model** accepts a self-contained, static GLB, triangulated OBJ, STL or mesh PLY. Capture six orthographic renders from a known mesh and optionally include calibrated first-hit surface maps. [3D.md](3D.md) documents the encoding. Measured maps take precedence in Auto.

## What the examples demonstrate

The tiger, grizzly, gray wolf, horse, zebra, winged angel, cedar villa, triumphal arch, cottage, bridge, 4×4 and porcelain jar use AI-generated references. The default tiger adds hand-measured sections and facial landmarks from samples/Tiger.json. To reproduce the unguided tiger, export its **Six-view ZIP** and upload that file. The other four mammals use six images alone. No finished animal mesh is loaded into the reconstruction worker. The bird uses six renders plus measured depth from the Smithsonian Open Access scan of [Cher Ami](https://3d.si.edu/object/3d/cher-ami:687b5a18-e20d-481c-bff3-698d506cd69b), National Museum of American History, CC0. The camera and bicycle use rendered views. Older stylized fox and elephant fixtures are kept under calibrated depth tests for regression checks.

Six views do not uniquely determine the hidden shape. Texture projection can stretch across inner limbs. Mouths, folds, fur direction, glass, reflective finishes, internal cavities and small hardware can be approximations. A shaded detail may be present only in the color map. Models are static, without animation rigs, production retopology or physically measured materials. See [Validation](VALIDATION.md) for the tests and limits.

## Develop and reproduce

Use Node.js 22 or 24 and npm. Run `npm ci`, then `npm run build` or `npm start`. The prebuilt standalone pages need no npm installation. Both networks are included in the release source ZIP. If missing in a checkout, use `npm run model` to fetch and verify the pinned files. See licenses/ for upstream credits. Model inference runs locally in a WebAssembly worker. Use `LITE=1 npm run build` for a compact-only build.

- `npm test` exercises masks, landmark matching, guides, calibrated fusion, through-holes, frame structure, edit strokes and mesh connectivity.
- `npm run test:browser`, `npm run test:bike`, `npm run test:animals`, `npm run test:wildlife` `npm run test:creative` and `npm run test:offline` run Chromium tests. Set CHROME or install Playwright Chromium with `npx playwright install chromium`. The offline test requires both model files. Browser tests write outputs to test-output/.
- `npm run samples` regenerates the sheet-based ZIPs from the checked-in reference images and high-resolution overrides.
- After the browser and wildlife tests, run `node scripts/showcase.mjs WildTiger Grizzly Wolf Horse Bicycle Expedition Porcelain Camera Bridge Cottage Pigeon Tiger` then `node scripts/gallery.mjs`. To render a rotation, set FRAMES=96 for the showcase command. Each frame is a new camera view of the reopened GLB.

- For the 3.1 subject gallery, run `node tests/wildlife.mjs Zebra Angel Villa Arch Ranger Bridge` after building, then `node scripts/showcase.mjs Zebra Angel Villa Arch Ranger Bridge` and `node scripts/gallery.mjs --creative`.

- `npm run test:finish` exercises the map download, grading, saved project, mobile layout and extra texture resolution.
- For the 3.2 gallery, run `node tests/wildlife.mjs WildTiger Jug VideoCam Croissant Villa Shell Watering Zebra Cake` then `node scripts/showcase.mjs WildTiger Jug VideoCam Croissant Villa Shell Watering Zebra Cake` and `node scripts/gallery.mjs --realism`. The optional OpenJug case uses the same input as Jug with the hollow preset.

- For the 3.3 gallery, run `node tests/wildlife.mjs Tiger WildTiger Villa FieldGlass Rat Boots Plant Whale Lamp Radio` after building. Then run `node scripts/showcase.mjs Tiger WildTiger Villa FieldGlass Rat Boots Plant Whale Lamp Radio` and `node scripts/gallery.mjs --any`.

### Red supercar depth experiment

Run `node tests/benchmark-car.mjs` for a Fine grid or append a resolution such as `160`. The benchmark samples the original 690 × 183 × 308 synthetic volume at reconstructed cell centers. It measures occupied volume intersection over union before mesh extraction. This measures shape only. A close silhouette can hide a large volume error.

| Input | Fine volume IoU | Accepted relative maps |
| --- | ---: | ---: |
| Six colors | 90.44% | — |
| Six colors + simulated gradients at 50% strength | 93.26% | 6 |
| Six colors + simulated gradients at 100% | 93.60% | 6 |
| Six colors + simulated gradients at 150% | 92.62% | 6 |
| Six colors + simulated gradients at 200% | 92.37% | 6 |
| Six colors + independent AI maps | 90.44% | 0 |
| Six colors + calibrated depth | 98.79% | — |

The simulated gradients start from known first hits, rescale each view independently, vary gamma by camera and add noise. The separate AI run used Depth Anything V2 Small on each color view at 518 pixels. The guard skipped this set because too few maps agreed with the hull. The results describe one synthetic car. They do not establish how reliably an image editor can predict depth from real photos.
