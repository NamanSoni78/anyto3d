import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'

async function loadGlb(bytes) {
  if (new DataView(bytes).getUint32(0, true) !== 0x46546c67) throw Error('Expected a binary glTF file.')
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => {
    if (!/^(blob:|data:(image\/(png|webp|jpeg)|application\/octet-stream);base64,)/i.test(url))
      throw Error('External assets are disabled. Export a self-contained GLB.')
    return url
  })
  return (await new GLTFLoader(manager).parseAsync(bytes, '')).scene
}

export function inspectModel(root) {
  let triangles = 0
  const parts = []
  root.traverse((obj) => {
    if (obj.isLight || obj.isCamera || obj.isLine || obj.isPoints) parts.push(obj)
    if (!obj.isMesh) return
    if (obj.isInstancedMesh || obj.isSkinnedMesh)
      throw Error('Use a static mesh with transforms applied.')
    const g = obj.geometry
    if (!g.attributes.position) throw Error('A mesh has no vertices.')
    const count = (g.index || g.attributes.position).count
    if (count % 3) throw Error('Import a triangulated surface.')
    triangles += count / 3
    if (!g.attributes.normal) g.computeVertexNormals()
    for (const mat of [].concat(obj.material)) {
      mat.fog = false
      if (mat.isMeshStandardMaterial) mat.metalness = Math.min(mat.metalness, 0.55)
    }
  })
  parts.forEach((o) => o.removeFromParent())
  if (!triangles || triangles > 1500000) throw Error('Use a surface mesh with 1 to 1,500,000 triangles.')
  const box = new T.Box3().setFromObject(root, true)
  const size = box.getSize(new T.Vector3()).toArray()
  if (!size.every(Number.isFinite) || Math.max(...size) < 1e-10) throw Error('Invalid mesh dimensions.')
  return { root, triangles, extent: Math.max(...size) }
}
export async function loadModel(file) {
  if (file.size > 100 * 1024 * 1024) throw Error('Import a model smaller than 100 MB.')
  const ext = file.name.split('.').pop().toLowerCase()
  let root
  if (ext === 'obj') root = new OBJLoader().parse(await file.text())
  else if (ext === 'glb') root = await loadGlb(await file.arrayBuffer())
  else if (ext === 'ply' || ext === 'stl') {
    const geometry = (ext === 'ply' ? new PLYLoader() : new STLLoader()).parse(await file.arrayBuffer())
    if (ext === 'ply' && !geometry.index)
      throw Error('A PLY file must include faces. Point clouds are unsupported.')
    const colors = !!geometry.attributes.color
    root = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        vertexColors: colors,
        color: colors ? 0xffffff : 0xa4b4ce,
        side: T.DoubleSide,
      })
    )
  } else throw Error('Choose a GLB, OBJ, PLY or STL model.')
  return { ...inspectModel(root), ext }
}
