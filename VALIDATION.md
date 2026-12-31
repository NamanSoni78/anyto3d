# anyto3d validation

## 3.3 geometry, edges and color

[All measurements](validation/anyto3d.csv) · [Inputs and lighting credits](validation/credits.md)

The test covers 30 Poly Haven objects, including all 14 previous subjects and 16 additional ones. Each reconstruction uses six orthographic color images. Eight different cameras per subject provide 240 evaluation views. Both releases use a 128-cell longest axis and the recommended mode, without supplied depth, neural inference, guide data or manual edits. The original meshes supply the reference images. The evaluation cameras are withheld from reconstruction. I used the results to develop the changes, so the objects are development examples.

| Mean across 30 subjects | Mech3D 3.2 | anyto3d 3.3 |
| --- | ---: | ---: |
| Silhouette intersection over union ↑ | 89.51% | 90.64% |
| Mean absolute RGB error ↓ | 9.49 | 9.11 |
| RGB error with mismatched cameras ↓ | 9.92 | 9.52 |

Nine outlines improved and 21 stayed level at two decimal places. The potted plant went from 72.70% to 80.99%, boots from 88.06% to 95.18%, bronze whale from 83.53% to 88.06% and field binoculars from 89.39% to 93.88%. Clean RGB error dropped for 29 subjects and tied for one. With two cameras artificially recolored, 29 improved while the bronze shark regressed from 17.62 to 17.83.

The method and the channel multipliers are described below. Both versions use identical crops. Transparent glass covers are omitted, including the lamp chimney. The inputs are clean base-color renders with alpha. The comparison does not measure performance on casual photos, moving subjects, translucent materials or mismatched generated poses. It excludes preview lighting, hair, surface maps and file encoding. The mean is computed from per-object scores rounded to two decimals and gives each object equal weight.

**Known difficult cases.** The controller has the lowest overlap at 79.42%. The patterned conch has the largest clean RGB error at 26.01 points. Thin radio cables can break or acquire extra material. The plant leaves and gaps between them remain approximate. Six photographs can leave several hidden surfaces completely unobserved. These measurements do not establish superiority over AI reconstruction services.

The 3.3 gallery uses reopened Fine-detail GLBs. WildTiger uses just the six exported cutouts. The separate Tiger model in the models ZIP adds the anatomy guide. The radio and lamp are shown with the same limitations as the inputs and reconstruction. The boots asset includes two pairs.

### Reproduce version 3.3

The test pack contains Inputs and Checks folders. Put their ZIP files side by side in test-output without unpacking the individual ZIPs. Only files from Inputs go into the studio. To regenerate these pictures from matching 1K assets, run `node scripts/references.mjs /path/to/References` for the original set and use `SUITE=extended` for the additions. The comparison uses the code in this project and the earlier src modules from commit ffbc71a. The test pack includes a baseline copy under Baseline/src.

Run the following in a POSIX shell with Node 22 or 24 and npm dependencies installed. Place Baseline under test-output. The generated report uses the recorded CSV scores. Compare fresh stdout with that CSV to verify the run.

```sh
for suite in main extended
do
  if [ "$suite" = extended ]; then label=base33; else label=new; fi
  SUITE=$suite SOURCE=../test-output/Baseline/src TAG=$label node scripts/measure.mjs
  SUITE=$suite SOURCE=../test-output/Baseline/src CAST=1 TAG=shift node scripts/measure.mjs
  SUITE=$suite TAG=any node scripts/measure.mjs
  SUITE=$suite CAST=1 TAG=anycast node scripts/measure.mjs
done
node scripts/report.mjs --any
```

For edge handling, `npm test` checks a perforated plate, comb teeth, diagonal brace and gasket for consistent winding, paired mesh edges and outline agreement. Other tests check opaque background contamination, thin strokes, transparent cutouts, planar normals, load orientation and parallel parts. The Fox and Elephant tests compare full reconstructed volumes with known voxel occupancy. The Auto fox volume score rose from 0.790 to 0.843. The test now checks the two presets against fixed reference thresholds and that Organic still improves on Auto.

## 3.2 color and geometry

[Per-object results](validation/realism.csv) · [Sources and credits](validation/credits.md)

The comparison uses 14 public-domain objects, six orthographic color renders per object and eight different evaluation angles. Each version received identical pictures. The test used the recommended shape, a 128-cell longest axis and no depth inputs, neural inference, anatomy guide or manual edits. The two versions can select different shape modes. The croissant now uses Organic. The eight target pictures were never inputs to reconstruction. I used the results to develop the changes, so these are development tests.

| Mean of 14 subjects | 3.1 | 3.2 |
| --- | ---: | ---: |
| Silhouette intersection over union, higher is better | 88.86% | 90.44% |
| Clean RGB error, lower is better | 12.28 | 11.02 |
| Mismatched RGB error, lower is better | 18.49 | 11.43 |

The silhouette improved for nine objects and stayed level for five at the reported precision. The jug improved from 92.43% to 97.99% and the watering can from 87.31% to 94.20%. The pedestal of the horse bust benefits from rejecting an aggressive curvature estimate. The wired controller remains the hardest outline at 79.42%. In both color trials, thirteen objects improved. Controller error increased from 7.24 to 8.01 on clean views and from 8.63 to 8.77 on mismatched views. The patterned shell retains the largest clean color error at 27.09.

The references are unlit base-color renders of 1K Poly Haven assets. Transparent glass covers were hidden for the clock and camera in both input and test frames. A second trial multiplies RGB by (0.63, 0.79, 0.90) on Front and (1.10, 0.90, 0.74) on Right, with 8-bit clipping. The target stays clean. This is a repeatable stress test of channel gains. Real cast shadows, reflections, moving subjects, camera distortion and unrelated generated details can cause larger errors.

The independent CPU rasterizer projects the actual reconstructed triangles into 256 × 256 images at azimuths 33°, 119°, 212° and 313° with elevations −23° and 31°. It compares outlines at alpha 128, and measures mean absolute sRGB error per channel on a 0–255 scale where both subjects overlap and the reference alpha is at least 250. It samples the unlit texture before file encoding. 3.1 includes contact darkening in that texture. 3.2 moves it to the material. Both geometry and color can change the score. These numbers exclude the contribution of new lighting, normal maps, PNG compression and fur. Each object pools pixels across its eight views before the simple average over objects.

These tests compare Mech3D versions. They do not establish performance against generative 3D services or guarantee photographic realism. Separate software-rendered browser checks cover finished GLB files and the interactive editor.

The gallery uses Fine detail (240 cells) and reopened GLBs. I added regressions for a thin handle that broke up at that resolution and stripes of overfilled geometry near the cake topping. Expect a thicker handle, a simplified spout, stretched shell markings and approximate animal feet. The texture editor test saved and restored a grade, checked a mobile viewport and generated a 3764 × 3936 atlas with extra detail. The separate Tiger texture ZIP has the same three PNGs as its GLB.

### Reproduce the camera tests

Extract the 3.2 references archive. From the project directory run `node scripts/references.mjs /path/to/References` with Node.js and Chromium. This creates test-output files, including a subject ZIP and a checks ZIP. Only the first is a model input. Alternatively, copy the files from Inputs and Checks into test-output. Run `node scripts/measure.mjs` for clean inputs and `CAST=1 TAG=shift node scripts/measure.mjs` for mismatched ones. Set SOURCE to a path from scripts to the 3.1 src folder (commit 96e6523), with TAG=before or CAST=1 TAG=cast31 for the older trial. The reference ZIP includes the older source modules for convenience. `node scripts/report.mjs` combines those renders with validation/realism.csv into test-output/Review.html.

## 3.1 examples and visual review

All six examples below use six color images alone, without anatomy files or measured depth. Five use generated reference images. The voxel ranger uses six projections of an original pixel skin. The photos were prepared before import. In the angel sheet I swapped the side cameras and reversed the underside's vertical direction. The villa and zebra use a connected-background cutout to protect light plaster and stripes. Use the individual ZIPs for the prepared inputs.

I reopened the exported GLBs and inspected their renders. The scores in this table measure how closely the reconstructed volume matches the six input masks. They do not evaluate unseen views or photorealism. The resolution is Fine for continuous geometry and 96 cells for the ranger. The GLB triangle count includes any fibers. All six GLBs passed glTF validation with zero errors and warnings. [Per-view results](validation/creative.csv) give the individual scores.

| Subject | Input silhouette overlap | GLB triangles | Visual and geometry checks |
| --- | ---: | ---: | --- |
| Plains zebra | 88.47% | 287,607 | Body, muzzle and tail connect. Stripes can cross seams on the inner legs. |
| Guardian angel | 89.02% | 175,404 | Both wings, head and plinth connect. The underside has the lowest overlap at 72.36%. |
| Cedar villa | 98.84% | 415,756 | Roof overhangs straight walls. Recessed windows remain closed. |
| Triumphal arch | 98.16% | 400,556 | All three arches are open. Some carvings are visible in color only. |
| Voxel ranger | 100.00% | 44 | Sharp corners and axis-aligned normals. Clothing layers are flattened. |
| Stone bridge | 97.43% | 192,744 | Existing sample rebuilt in the new architecture mode. Overlapping inner walls can reuse outside textures. |

The first angel lost most of both wings. Fitting the central figure and wings separately recovered the silhouette. A scanline from a protruding chin could break the neck at high detail, so the estimator now filters adjacent profile measurements. The first villa had rounded walls and cut-through patches caused by white plaster. A separate building mode and a connected background mask fixed those problems in this example. A single stray foreground pixel in the zebra's underside image distorted its depth and detached its muzzle. The connected background option now filters tiny disconnected fragments.

The 31 automated tests include connectivity at three resolutions for the angel, villa, arch and zebra, tests for arch openings, window recesses and the skin projections, plus previous wildlife and geometry checks. Browser tests exercise the source comparison slider, skin preview, classic and slim arm widths, project save and reload, the narrow-screen dialog and individual ZIP upload. The original 16-mesh development benchmark below measures a different task and predates the new modes.

## Previous 16-mesh benchmark

For each of 16 reference meshes I rendered the same six orthographic color views and a separate set of linear depth maps. I reconstructed at 128 cells on the longest axis and compared the result against the reference from 12 additional angles. These evaluation cameras use four azimuths (32°, 124°, 221°, 317°) and three elevations (−25°, 22°, 51°). Each silhouette score is intersection over union, averaged across angles, then across subjects with equal weight. Depth error is the absolute difference in the nearest surface on shared pixels, divided by the longest object dimension.

The views are aligned renders. Several of these objects informed the algorithm changes. The camera angles were held out, so these results describe a development benchmark on aligned renders. It measures geometric agreement. It cannot assess realistic fur, texture seams, material response or the artistic quality of an asset.

## Geometry results

All columns below give mean silhouette overlap in percent. Plain uses Preserve edges. Auto uses six color pictures. AI adds optional monocular relief to Auto. Depth adds measured first-hit maps. Only the last column has measured depths.

| Subject | Plain | Auto | AI | Depth |
| --- | ---: | ---: | ---: | ---: |
| Chair | 74.16 | 84.60 | 84.62 | 90.66 |
| School | 93.13 | 93.50 | 93.70 | 98.04 |
| Stool | 63.79 | 92.35 | 92.36 | 98.51 |
| Armchair | 73.85 | 80.29 | 80.36 | 93.24 |
| Table | 94.47 | 94.55 | 94.97 | 99.06 |
| Football | 89.69 | 99.62 | 99.63 | 99.81 |
| Bust | 83.65 | 92.00 | 92.25 | 99.56 |
| Lantern | 85.40 | 91.29 | 91.31 | 95.90 |
| Gothic | 84.11 | 85.00 | 85.02 | 93.12 |
| Hydrant | 81.17 | 89.15 | 89.10 | 97.50 |
| Kettle | 86.87 | 94.88 | 94.98 | 98.23 |
| Pot | 92.21 | 98.01 | 97.95 | 99.61 |
| Pigeon | 84.37 | 91.74 | 91.57 | 98.30 |
| Apple | 89.48 | 98.05 | 98.05 | 99.77 |
| Bowl | 88.98 | 92.17 | 92.68 | 99.48 |
| Vase | 87.89 | 99.70 | 99.69 | 99.61 |
| **Mean** | **84.58** | **92.31** | **92.39** | **97.53** |

Mean depth errors were 3.64% for Plain, 2.45% for Auto, 2.41% with AI relief and 0.37% with measured depth. See [raw results](validation/geometry.csv). A high score can mask substantial mistakes. For example, the closed bowl and the hollow one have similar outlines. Selecting Open bowl or vase reduced the bowl's mean depth error from 9.35% to 4.13% and the vase's from 3.21% to 0.83%. The interior shape and thickness remain guesses.

The stool improved from 63.79% to 92.35% after accounting for rails underneath a round seat. The carved chair improved from 74.16% to 84.60%. The armchair remained difficult at 80.29%. Fine carved details, rail positions and overlapping parts are ambiguous. The hydrant reference includes two objects with thin hanging chains. Fragments and stretched protrusions are possible.

## Wildlife and real photos

The tiger, wolf, bear and horse tests use matched AI-generated views. All four unaided reconstructions produced a single connected body mesh at 88, 160 and 240 cells. Coat geometry is separate. Side, front, oblique and rear inspection revealed tail/leg fusion, projection of duplicate eyes and contamination from white background. The fitted model now separates a hanging tail, matches eyes when multiple views agree and uses interior color at the mask boundary. Inner limbs, paws and the undersides of jaws still show some stretching. The guided tiger uses additional human-placed sections. The taxidermy pigeon uses a real museum scan as its reference.

For a separate 2D cutout check, I used the first 48 regular JPEGs in the [Oxford-IIIT Pet Dataset](https://www.robots.ox.ac.uk/~vgg/data/pets/) image archive, in archive order. I compared full-size masks to the annotated foreground (1) and background (2), ignoring the uncertain border (3). Mean mask IoU rose from 41.92% with the default color cutout to 89.68% with U²-NetP and edge refinement. The lowest neural result was 35.30%. Check masks before generating. This test uses independent single photos without 3D ground truth. The dataset images are not redistributed. See [per-image scores](validation/cutouts.csv).

## Earlier browser checks and benchmark reproduction

The browser tests use Chromium with a loopback server and software WebGL. They exercise GLB, STL, ZIP, project editing, mobile layout, the prompt download, local inference, the six-panel splitter and transfer to the original tool. The 11 wildlife-library and object GLBs plus the camera were checked with the Khronos glTF validator. The gallery uses reopened GLBs. No image generation is used in those renders. Physical sizes are illustrative, chosen for the demonstration. The scene is static.

The companion reference pack includes the normalized reference orientations used for comparison and the original six-view inputs. Extract the outer archive first. Choose an individual archive in Color for a six-picture build or Depth to try calibrated fusion. For example, with the pack unpacked at references/ inside the project, run

```sh
node scripts/compare.mjs references/Models/Stool.glb references/Depth/Stool.zip 128
TEST_AI=1 VESSEL=1 node scripts/compare.mjs references/Models/Bowl.glb references/Depth/Bowl.zip 128
```

## Sources

Public-domain model references and their rendered views are covered by CC0. The original models remain the work of their credited authors.

- Apple • [Food Apple 01](https://polyhaven.com/a/food_apple_01), Oliver Harries, Poly Haven.
- Armchair • [Chinese Armchair](https://polyhaven.com/a/chinese_armchair), Kirill Sannikov, Poly Haven.
- Bowl • [Wooden Bowl 01](https://polyhaven.com/a/wooden_bowl_01), Oliver Harries, Poly Haven.
- Bust • [Marble Bust 01](https://polyhaven.com/a/marble_bust_01), Rico Cilliers, Poly Haven.
- Chair • [Wooden Chair 01](https://polyhaven.com/a/WoodenChair_01), Jake Mobley, Poly Haven.
- Football • [Dirty Football](https://polyhaven.com/a/dirty_football), Rohit Seervi, Poly Haven.
- Gothic • [Gothic Statue](https://polyhaven.com/a/gothic_statue), Benny Weimer, Poly Haven.
- Hydrant • [Fire Hydrant](https://polyhaven.com/a/fire_hydrant), Gonçalo Felício, Poly Haven.
- Kettle • [Vintage Electric Kettle](https://polyhaven.com/a/vintage_electric_kettle), SV Garip, Poly Haven.
- Lantern • [Lantern 01](https://polyhaven.com/a/Lantern_01), Rajil Jose Macatangay, Poly Haven.
- Pigeon • [Cher Ami](https://3d.si.edu/object/3d/cher-ami:687b5a18-e20d-481c-bff3-698d506cd69b), Smithsonian National Museum of American History, Smithsonian Open Access. Rotated for a broadside front.
- Pot • [Pot Enamel 01](https://polyhaven.com/a/pot_enamel_01), Kuutti Siitonen, Poly Haven.
- School • [School Chair 01](https://polyhaven.com/a/SchoolChair_01), Ethan Place, Poly Haven.
- Stool • [Wooden Stool 01](https://polyhaven.com/a/wooden_stool_01), Kuutti Siitonen, Poly Haven.
- Table • [Chinese Tea Table](https://polyhaven.com/a/chinese_tea_table), Kirill Sannikov, Poly Haven.
- Vase • [Antique Ceramic Vase 01](https://polyhaven.com/a/antique_ceramic_vase_01), James Ray Cock, Poly Haven.
