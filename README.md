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

## What's new in 3.4

- Try **Examples → Sprint · red coupe** or [download its 12-image ZIP](samples/SprintG2.zip). Six AI-generated views each have their own RGB map. The maps carry depth, confidence and roughness.
- Make your own maps from six images using **Gradient 2 → Create maps**. Inspect the channels and the resulting cuts, repair individual pixels with brushes and download a new pack. The Lite edition can read and edit these packs. Use the web or full offline edition to estimate depth locally.
- The importer fits gradients against the other views, limits cuts near edges and reduces the effect of conflicting estimates. The vehicle fit now accounts for the extra width at mirrors and smooths shading across body panels.
- For known geometry, the new layered format adds precision to first hits or describes a verified gap behind a surface. [See the benchmark and limits](#red-supercar-depth-experiment).

## Studio tools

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

**Upload ZIP** accepts six named colors alone or those six colors with six registered PNG maps. The archive must have a single map format. Every map must match its own reference in resolution, orientation, crop and silhouette. Prefer opaque, raw 8-bit RGB maps up to 1600 px per side with all channels zero outside the mask. Avoid color profiles, lossy compression and interpolation. For earlier images with a nontransparent background, clean the cutout before making maps.

| Filename example | Data carried by one pixel |
| --- | --- |
| `Front.g2.png` | Relative depth in red (1 far to 255 near), confidence in green (0 excludes the pixel), roughness in blue (0 automatic, 1 smooth to 255 matte) |
| `Front.gradient.png` | Earlier single-channel relative depth, white nearest |
| `Front.layers.png` | Measured first hit with a fractional byte, or measured first entry, exit and next entry |
| `Front.depth.png` | Measured linear first hit in grayscale, white nearest |

**For AI images or photos**, use [3D.md](3D.md) or start with the six colors. Choose **Gradient 2 → Create maps** to run Depth Anything V2 Small twice on each view. The second pass flips the original horizontally and the studio maps both predictions back to the same pixels. Agreement increases confidence. A stable prediction can still be wrong. The studio leaves blue at zero for automatic materials. The Sprint demo has additional roughness hints based on its particular paint, glass and tire colors.

**Inspect G2** shows depth, confidence, roughness, packed RGB and source color. After a build with accepted maps, **Depth cuts** projects the removed cells onto each camera in orange. The count excludes sub-cell edits and smoothing. A skipped camera can show cuts made by the others. Click a source thumbnail to paint confidence, roughness or depth. For instance, paint confidence at 0% over a reflection that the estimator mistakes for a dent. Use **Undo** as needed, then **Apply changes** and generate again. **Download 12 images** saves a reusable ZIP with the edits. Save a project to keep settings such as depth strength and direction as well.

**Fitted** means at least four views agree closely enough to fit the relative depth to the initial solid. **Local** means weaker signals can contribute limited cuts where other views also support them. When there is no strong set, local carving requires two complete opposing pairs. The inspector marks unreliable maps **Skipped**. Under **Advanced**, adjust depth strength, flip dark-near maps or switch off roughness hints. Inspect the result in Solid. Very thin details, shadows and reflections can confuse depth estimation, and hidden surfaces can differ from the actual object.

**For known geometry**, see the renderer instructions in [3D.md](3D.md) and try [the layered supercar](samples/SupercarLayers.zip). Measured distances must use a common object scale and orthographic rays. For `.layers.png`, a zero blue byte means green carries fractional precision. A positive blue byte means green and blue encode an exit and subsequent entry. These intervals can represent air that is completely invisible in color photos. They require a renderer or measured data. Inventing them from predicted depth can cut holes in a solid object.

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

**Draft**, **Standard**, **Fine** and **Ultra** use 88, 160, 240 and 320 cells on the longest axis. Ultra supports 128-cell block builds. On blended meshes it enables up to 4096-pixel atlases with bounded bicubic filtering. Fine enables extra texture detail for uploads when the browser reports at least 8 GB device memory. Gradient 2 generation uses 378 pixels for Draft and Standard and 518 for Fine and Ultra. The single-pass AI detail option uses a target of 336 pixels on Draft and Standard, 420 on Fine and 518 on Ultra. Larger grids and textures can require substantial memory. Try Fine or Standard if a build exceeds the device limits. Start with Draft, inspect Solid, then use Fine for delivery. Under Advanced settings set known proportions, allow a two-cell alignment tolerance, adjust AI strength or select a short or shaggy coat. Turning off blending uses a simpler six-tile projection. Very thin spokes, chains and whiskers are especially sensitive to resolution. Fine with AI can use substantial memory and CPU.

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

- `npm run test:gradients` checks the web build, map inspector, brush edits, undo and lossless G2 channel export in Chromium.
- `npm run test:finish` exercises the map download, grading, saved project, mobile layout and extra texture resolution.
- For the 3.2 gallery, run `node tests/wildlife.mjs WildTiger Jug VideoCam Croissant Villa Shell Watering Zebra Cake` then `node scripts/showcase.mjs WildTiger Jug VideoCam Croissant Villa Shell Watering Zebra Cake` and `node scripts/gallery.mjs --realism`. The optional OpenJug case uses the same input as Jug with the hollow preset.

- For the 3.3 gallery, run `node tests/wildlife.mjs Tiger WildTiger Villa FieldGlass Rat Boots Plant Whale Lamp Radio` after building. Then run `node scripts/showcase.mjs Tiger WildTiger Villa FieldGlass Rat Boots Plant Whale Lamp Radio` and `node scripts/gallery.mjs --any`.

### Red supercar depth experiment

The [Sprint pack](samples/SprintG2.zip) starts from a [new image sheet](samples/Sprint-sheet.png). The images were split, isolated and estimated separately. To repeat the full paired inference at 518 px with the demo material preset, run the following commands from the repository root. Choose a new output filename each time.

```sh
npm ci
npm run model
node scripts/gradient-pack.mjs samples/Sprint.zip Sprint-test.zip --red-car
```

For other subjects, omit `--red-car`. The script accepts six named color PNGs up to 1600 pixels per side. The demo recovered five local estimates at Fine. The underside was too uncertain for depth fitting. Small ridges remain at the rear deck and around the mirrors. The 96% silhouette fit describes the six projected outlines. There is no reference mesh for this AI design, so its true volume accuracy is unknown.

The picture below is a view of the exported GLB, scaled to 4.6 m along the longest axis. [Inspect where the five accepted views removed material](validation/sprint-cuts.jpg).

![Reconstruction of the red Sprint coupe from six color views with six estimated maps](validation/sprint.jpg)

#### Controlled comparisons

For quantitative results we used a **different car** with known 690 × 183 × 308 voxel occupancy. Run `node scripts/depth-experiment.mjs` and then `node tests/benchmark-car.mjs`. Append `160` or `320` to the second command for another grid size. The default is Fine (240). The table reports 3D intersection over union of occupied cells sampled at the same locations before mesh extraction. A larger fraction means better volume overlap. This metric does not measure texture quality or photorealism.

| Evidence on the same six renders | Volume overlap |
| --- | ---: |
| Color images alone | 90.44% |
| Single-pass AI estimates, older fitting | 90.44% |
| Same AI estimates, new fitting | 90.60% |
| Two AI passes per view, confidence from agreement | 90.80% |
| Simulated noisy relative depth, older fitting | 93.60% |
| Same noisy depth, new fitting | 96.99% |
| Corrupted center strips, full confidence | 92.18% |
| Same corruption, affected pixels excluded with green = 0 | 95.62% |
| Measured grayscale first hits | 98.79% |
| Measured entry, exit and re-entry where available | 99.43% |
| High-precision measured first hits | 99.98% |

The [simulated maps](samples/SupercarG2.zip) start from real first intersections of this reference volume, with independent rescaling, gamma changes and noise. Their red channel is identical to the [earlier relative pack](samples/Supercar.zip). The improvement on that pair comes from the new fitting. Blue affects the material only. On those maps, 50%, 100%, 150% and 200% depth strength gave 94.87%, 96.99%, 93.60% and 90.09% respectively. Start at 100%.

The measured rows use renderer data unavailable from ordinary photos. High precision was best on this particular car. In a separate test, six first-hit images of a solid cube and a cube with a sealed cavity were identical. Measured layers recovered the correct hollow volume of 87.5% of the solid. See [the channel tests](tests/channels.test.js).

For additional known shapes, run `node --test tests/animals.test.js`. The stylized fox and elephant fixtures have a 128-cell longest axis. In these tests the simulated inputs apply a nonlinear transform to measured first hits. The paired AI inputs come from the color images alone.

| Fixture | Six colors | Older simulated | New simulated | Paired AI |
| --- | ---: | ---: | ---: | ---: |
| Fox | 84.32% | 86.77% | 89.65% | 84.32% |
| Elephant | 78.94% | 84.26% | 94.88% | 79.46% |

Weak paired estimates on the fox were skipped. The automatic depth improvements are modest on these fixtures. None of these experiments establishes accuracy on arbitrary photographs, moving subjects or unseen surfaces.
