import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
// Mean radiant intensities of the included equirectangular panoramas.
// Match diffuse intensity across sets. Keep a small neutral fill for deep shadows.
export const rigs = [
  ['neutral', 'Neutral', 1],
  ['studio_small_08', 'Softbox studio', 0.834],
  ['kloppenheim_06', 'Outdoor daylight', 0.539],
  ['qwantani_dusk_2', 'Dusk', 0.681],
]
export function setLight(scene, rig, angle, power, studio = null, shine = 0) {
  const [id, , mean] = rigs[rig] || rigs[0]
  const live = id !== 'neutral'
  if (live) {
    if (scene.environment?.name !== id) {
      const base64 = document.getElementById(id).textContent
      const raw = Uint8Array.fromBase64
        ? Uint8Array.fromBase64(base64)
        : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const { width, height, data } = new HDRLoader().parse(raw.buffer)
      const map = new T.DataTexture(data, width, height, T.RGBAFormat, T.HalfFloatType)
      map.name = id
      map.mapping = T.EquirectangularReflectionMapping
      map.colorSpace = T.LinearSRGBColorSpace
      map.flipY = true
      map.minFilter = map.magFilter = T.LinearFilter
      map.needsUpdate = true
      if (scene.environment?.name) scene.environment.dispose()
      scene.environment = map
    }
    scene.environmentIntensity = (0.76 * power) / mean
  } else {
    if (scene.environment?.name) scene.environment.dispose()
    scene.environment = studio
    scene.environmentIntensity = (0.32 + shine) * power
  }
  const rad = (angle * Math.PI) / 180
  scene.environmentRotation.y = rad
  for (const lamp of scene.children.filter((o) => o.isLight)) {
    lamp.userData.power ??= lamp.intensity
    lamp.intensity = lamp.userData.power * power * (live ? 0.26 : 1)
    if (lamp.isDirectionalLight) {
      lamp.userData.axis ??= lamp.position.clone()
      lamp.position.copy(lamp.userData.axis).applyAxisAngle(new T.Vector3(0, 1, 0), rad)
    }
  }
}
