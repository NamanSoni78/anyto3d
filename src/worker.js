import { surfaceMaps } from './surface.js'
import { groom, whiskers } from './groom.js'
import { bakeSurface } from './bake.js'
import { reconstruct } from './reconstruct.js'
import { atlas, unwrap } from './texture.js'
onmessage = ({ data: { photos, options } }) => {
  try {
    const progress = (percent, message) => postMessage({ percent, message })
    const voxel = options.shape === 'blocks'
    const blend = !voxel && options.blend !== false
    options.shading = blend
    const mesh = reconstruct(photos, options, progress)
    progress(80, 'Projecting six views')
    const baked = blend ? bakeSurface(mesh, photos, options, progress) : null
    const geometry = baked?.geometry || unwrap(mesh)
    let texture, normal, orm
    if (baked) {
      const out = new OffscreenCanvas(baked.width, baked.height)
      out.getContext('2d').putImageData(new ImageData(baked.pixels, baked.width), 0, 0)
      texture = out.transferToImageBitmap()
      if (options.maps !== false) {
        progress(96, 'Building normal and roughness maps')
        const maps = surfaceMaps(
          baked.pixels,
          baked.shadow,
          baked.width,
          baked.height,
          baked.pad,
          baked.material
        )
        const send = (pixels) => {
          out.getContext('2d').putImageData(new ImageData(pixels, baked.width), 0, 0)
          return out.transferToImageBitmap()
        }
        normal = send(maps.normal)
        orm = send(maps.orm)
      }
    } else {
      progress(92, 'Packing textures')
      texture = atlas(
        photos,
        mesh.boxes,
        voxel ? 1024 : options.resolution >= 200 ? 1280 : options.resolution >= 128 ? 896 : 512,
        voxel
      )
    }
    const { size, scores, volume, n, differences } = mesh
    const style = voxel ? 'off' : (options.coat ?? (options.shape === 'wildlife' ? 'short' : 'off'))
    let fur, bristles
    if (style !== 'off') {
      progress(97, 'Grooming coat')
      fur = groom(geometry, mesh, style, options.resolution, baked)
      bristles = whiskers(mesh)
    }
    postMessage(
      {
        geometry,
        fur,
        bristles,
        voxel,
        normal,
        orm,
        support: baked?.support,
        vehicle: mesh.vehicle,
        gradientViews: mesh.gradientViews,
        gradientReport: mesh.gradientReport,
        gradientCuts: mesh.gradientCuts,
        gapCount: mesh.gapCount,
        method: mesh.wheels
          ? mesh.wheels.wheels.length + ' axles · rounded tires and wheel wells'
          : mesh.vehicle
            ? 'Vehicle panels · no reliable axle fit'
            : mesh.repeated
              ? 'Parallel rounded sections'
              : mesh.attached
                ? 'Round body and attachments'
                : mesh.rounded
                  ? 'Adaptive corner rounding'
                  : null,
        gains: baked?.gains,
        baked: !!baked,
        size,
        scores,
        volume,
        n,
        differences,
        texture,
      },
      [
        ...[geometry, fur, bristles]
          .filter(Boolean)
          .flatMap((g) => Object.values(g).map((a) => a.buffer)),
        ...(baked ? [baked.support.colors.buffer] : []),
        ...[texture, normal, orm].filter(Boolean),
      ]
    )
  } catch (e) {
    postMessage({ error: e.message })
  }
}
