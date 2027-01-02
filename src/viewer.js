import { setLight } from './lighting.js'
import { zipSync, strToU8 } from 'fflate'
import { grade, finishSettings } from './surface.js'
import { makeShadow, updateShadow } from './shadow.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { canvas } from './images.js'

export class Viewer {
  constructor(host) {
    this.host = host
    const scene = (this.scene = new T.Scene())
    const camera = (this.camera = new T.PerspectiveCamera(31, 1, 0.005, 100))
    const renderer = (this.renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    }))
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.NeutralToneMapping
    host.append(renderer.domElement)
    const orbit = (this.orbit = new OrbitControls(camera, renderer.domElement))
    orbit.enableDamping = true
    orbit.minDistance = 0.43
    orbit.maxDistance = 8
    orbit.autoRotateSpeed = 2.4
    orbit.addEventListener('change', () => this.invalidate())
    scene.add(new T.HemisphereLight(0xffffff, 0xf6f6f6, 1.94))
    for (const [x, y, z, power] of [
      [-2, 4, 4, 1.46],
      [3, 1.6, 1, 0.76],
      [2, 3, -3, 1.05],
    ]) {
      const light = new T.DirectionalLight(0xffffff, power)
      light.position.set(x, y, z)
      scene.add(light)
    }
    const grid = (this.grid = new T.GridHelper(12, 120, 0xb7bdc6, 0xc1c5cb))
    grid.material.transparent = true
    grid.material.opacity = 0.3
    grid.material.depthWrite = false
    scene.add(grid)
    scene.fog = new T.FogExp2(0xeff0f2, 0.31)
    this.shadow = makeShadow()
    scene.add(this.shadow)
    this.power = 1
    this.rig = 0
    this.angle = 0
    this.mode = 'texture'
    this.resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = host
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      if (!this.initial || this.lastAspect !== camera.aspect) this.home()
      this.lastAspect = camera.aspect
      this.initial = true
    })
    this.resize.observe(host)
    this.home()
  }
  invalidate() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = null
      this.orbit.update()
      this.renderer.render(this.scene, this.camera)
      this.gizmo()
      if (this.orbit.autoRotate) this.invalidate()
    })
  }
  gizmo() {
    const c = document.querySelector('#axes'),
      ctx = c.getContext('2d')
    ctx.clearRect(0, 0, c.width, c.height)
    const inv = this.camera.quaternion.clone().invert()
    const axes = ['X', 'Y', 'Z'].map((letter, i) => {
      const v = new T.Vector3().setComponent(i, 1).applyQuaternion(inv)
      return {
        x: 90 + v.x * 60,
        y: 90 - v.y * 60,
        z: v.z,
        letter,
        color: ['#dc5948', '#379a72', '#4482d1'][i],
      }
    })
    for (const { x, y, letter, color } of axes.sort((a, b) => a.z - b.z)) {
      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(90, 90)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, 17, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = 'bold 20px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = 'white'
      ctx.fillText(letter, x, y + 7)
    }
  }
  home() {
    const s = this.size || [1, 0.7, 0.5],
      aspect = this.camera.aspect || 1
    this.camera.fov = this.wildlife ? 19 : 31
    this.camera.updateProjectionMatrix()
    const factor = Math.tan((31 * Math.PI) / 360) / Math.tan((this.camera.fov * Math.PI) / 360)
    this.scene.fog.density = 0.31 / factor
    const distance =
      factor *
      Math.max(
        1.35,
        ((s[0] * 0.87 + s[2] * 0.49) * 2.62) / aspect,
        (s[1] + 0.28 * s[2] + 0.15 * s[0]) * 2.7
      )
    this.orbit.maxDistance = Math.max(8, distance * 2)
    this.camera.position
      .set(
        this.wildlife ? 0.64 : this.organic ? 0.64 : -0.61,
        this.wildlife ? 0.135 : this.organic ? 0.25 : 0.43,
        1
      )
      .normalize()
      .multiplyScalar(distance * (this.wildlife ? 0.826 : 1))
    this.orbit.target.set(0, 0, 0)
    this.orbit.update()
    this.invalidate()
  }
  zoom(factor) {
    const t = this.orbit.target
    this.camera.position.sub(t).multiplyScalar(factor).add(t)
    this.orbit.update()
  }
  setMode(mode) {
    if ((mode === 'albedo' || mode === 'support') && !this.surface) mode = 'texture'
    if (this.surface) {
      const m = this.surface
      if (mode === 'support' && !m.overlay) {
        const g = m.buffer.clone()
        g.setAttribute('color', new T.BufferAttribute(m.colors, 3, true))
        m.overlay = g
      }
      m.model.geometry = mode === 'support' ? m.overlay : m.buffer
    }
    this.mode = mode
    if (!this.mesh) return
    for (const [obj, original] of this.originals) {
      obj.material = mode === 'texture' ? original : this.materials[mode]
      if (obj.userData.fibers) obj.visible = mode === 'texture'
    }
    this.shadow.visible = mode !== 'wire' && this.showShadow !== false
    this.invalidate()
  }
  clear() {
    if (this.surface) {
      this.surface.model.geometry = this.surface.buffer
      this.surface.overlay?.dispose()
    }
    if (this.mode === 'support' || this.mode === 'albedo') this.mode = 'texture'
    this.surface = null
    this.reflector = null
    this.shine = 0
    if (!this.rig) this.scene.environment = null
    if (this.mesh) {
      this.scene.remove(this.mesh)
      const textures = new Set(),
        materials = new Set(Object.values(this.materials))
      for (const [obj, original] of this.originals) {
        obj.geometry.dispose()
        for (const mat of [].concat(original)) materials.add(mat)
      }
      for (const mat of materials) {
        for (const v of Object.values(mat)) if (v?.isTexture) textures.add(v)
        mat.dispose()
      }
      for (const t of textures) {
        t.dispose()
        t.image?.close?.()
      }
      this.originals.clear()
      this.mesh = null
    }
    this.shadow.visible = false
    this.invalidate()
  }
  show({ geometry, texture, normal, orm, support, baked, voxel, fur, bristles }) {
    const buffer = new T.BufferGeometry()
    for (const name of ['position', 'normal', 'uv'])
      buffer.setAttribute(name, new T.BufferAttribute(geometry[name], name === 'uv' ? 2 : 3))
    buffer.setIndex(new T.BufferAttribute(geometry.index, 1))
    const c = canvas(texture.width, texture.height)
    c.getContext('2d').drawImage(texture, 0, 0)
    texture.close()
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = voxel ? 1 : 8
    if (voxel) {
      map.magFilter = T.NearestFilter
      map.minFilter = T.NearestMipmapNearestFilter
    }
    const dataMap = (bitmap) => {
      const image = canvas(bitmap.width, bitmap.height)
      image.getContext('2d').drawImage(bitmap, 0, 0)
      bitmap.close()
      const resource = new T.CanvasTexture(image)
      resource.anisotropy = 4
      return resource
    }
    const packed = orm ? dataMap(orm) : null
    const relief = normal ? dataMap(normal) : null
    if (relief) {
      buffer.computeTangents()
      const t = buffer.attributes.tangent,
        v = new T.Vector3(),
        n = new T.Vector3()
      // A collapsed UV triangle has no preferred direction. Supply an
      // orthogonal tangent for viewers requiring a unit glTF frame.
      for (let i = 0; i < t.count; i++) {
        n.fromBufferAttribute(buffer.attributes.normal, i)
        if (!(n.lengthSq() > 1e-12)) {
          n.set(0, 1, 0)
          buffer.attributes.normal.setXYZ(i, 0, 1, 0)
        }
        v.fromBufferAttribute(t, i)
        if (Math.abs(v.lengthSq() - 1) < 0.0001 && Math.abs(v.dot(n)) < 0.0001) continue
        if (Math.abs(n.x) < 0.9) v.set(1, 0, 0)
        else v.set(0, 1, 0)
        v.cross(n).normalize()
        t.setXYZW(i, v.x, v.y, v.z, 1)
      }
    }
    const model = new T.Mesh(
      buffer,
      new T.MeshStandardMaterial({
        map,
        normalMap: relief,
        aoMap: packed,
        roughnessMap: packed,
        metalnessMap: packed,
        roughness: this.organic ? 0.95 : 0.72,
        fog: false,
      })
    )
    model.name = 'Six-view reconstruction'
    for (const data of [fur, bristles]) {
      if (!data?.position?.length) continue
      const g = new T.BufferGeometry()
      for (const key of ['position', 'normal', 'uv'])
        if (data[key]) g.setAttribute(key, new T.BufferAttribute(data[key], key === 'uv' ? 2 : 3))
      if (data.index) g.setIndex(new T.BufferAttribute(data.index, 1))
      if (!data.normal) g.computeVertexNormals()
      const mat =
        data === fur
          ? new T.MeshStandardMaterial({ map, roughness: 1, fog: false })
          : new T.MeshStandardMaterial({
              color: 0xeee1cc,
              roughness: 0.6,
              fog: false,
              side: T.DoubleSide,
            })
      const item = new T.Mesh(g, mat)
      item.userData.fibers = true
      item.name = data === fur ? 'Coat' : 'Whiskers'
      model.add(item)
    }
    const material = model.material
    this.useModel(model)
    if (baked) {
      this.surface = {
        map,
        material,
        packed,
        relief,
        model,
        buffer,
        colors: support.colors,
        key: '0,100,100,0,0,0',
      }
      this.materials.support = new T.MeshBasicMaterial({
        vertexColors: true,
        fog: false,
        toneMapped: false,
      })
      this.materials.albedo = new T.MeshBasicMaterial({ map, fog: false, toneMapped: false })
    }
  }
  finish(settings) {
    const s = this.surface
    if (!s) return
    const f = (s.values = finishSettings(settings))
    s.material.normalScale.setScalar(f.relief / 100)
    s.material.roughness = f.roughness / 100
    s.material.metalness = f.metal / 100
    s.material.aoMapIntensity = f.occlusion / 100
    // Soft boxes for reflective finishes. Scene-only, never in the GLB.
    if (f.metal > 0 || f.roughness < 50) {
      if (!this.studio) {
        const c = canvas(512, 256),
          ctx = c.getContext('2d')
        const light = ctx.createLinearGradient(0, 0, 0, 256)
        for (const [stop, color] of [
          [0, '#e0e3e7'],
          [0.42, '#626975'],
          [0.54, '#252931'],
          [0.58, '#b2b5bb'],
          [1, '#7a7a7a'],
        ])
          light.addColorStop(stop, color)
        ctx.fillStyle = light
        ctx.fillRect(0, 0, 512, 256)
        ctx.fillStyle = 'white'
        for (const x of [20, 130, 305, 410]) ctx.fillRect(x, 52, x === 305 ? 65 : 34, 76)
        this.studio = new T.CanvasTexture(c, T.EquirectangularReflectionMapping)
        this.studio.colorSpace = T.SRGBColorSpace
      }
      this.reflector = this.studio
    } else this.reflector = null
    this.shine = f.metal / 100
    this.lighting()
    const key = [f.exposure, f.saturation, f.contrast, f.warmth, f.shadows, f.highlights].join(',')
    if (s.key !== key) {
      const c = s.map.image,
        ctx = c.getContext('2d')
      s.original ??= ctx.getImageData(0, 0, c.width, c.height)
      const dst = ctx.createImageData(c.width, c.height)
      grade(s.original.data, dst.data, f)
      ctx.putImageData(dst, 0, 0)
      s.map.needsUpdate = true
      s.key = key
    }
    this.invalidate()
  }
  async texturePack() {
    const { map, relief, packed, values } = this.surface
    const files = {
      'Material.json': strToU8(
        JSON.stringify(
          {
            orientation: 'Same rows as embedded GLB images',
            baseColor: 'sRGB, color adjustments applied',
            normal: 'linear tangent space',
            orm: 'linear R occlusion, G roughness, B metalness',
            factors: {
              normalScale: values.relief / 100,
              roughness: values.roughness / 100,
              metallic: values.metal / 100,
              occlusionStrength: values.occlusion / 100,
            },
            settings: values,
          },
          null,
          2
        )
      ),
    }
    const c = canvas(map.image.width, map.image.height),
      ctx = c.getContext('2d')
    ctx.translate(0, c.height)
    ctx.scale(1, -1)
    for (const [name, m] of Object.entries({ BaseColor: map, Normal: relief, ORM: packed })) {
      if (!m) continue
      ctx.drawImage(m.image, 0, 0)
      const png = await new Promise((resolve) => c.toBlob(resolve, 'image/png'))
      files[name + '.png'] = new Uint8Array(await png.arrayBuffer())
    }
    return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
  }
  useModel(model) {
    this.clear()
    this.originals = new Map()
    model.traverse((o) => {
      if (o.isMesh) this.originals.set(o, o.material)
    })
    this.materials = {
      solid: new T.MeshStandardMaterial({
        color: 0xaab5c8,
        roughness: 0.59,
        fog: false,
        side: T.DoubleSide,
      }),
      wire: new T.MeshBasicMaterial({ color: 0x283c57, wireframe: true, fog: false }),
    }
    const box = new T.Box3()
    model.updateMatrixWorld(true)
    for (const obj of this.originals.keys()) {
      if (obj.userData.fibers) continue
      obj.geometry.computeBoundingBox()
      box.union(obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld))
    }
    if (box.isEmpty()) box.setFromObject(model, true)
    const center = box.getCenter(new T.Vector3())
    const size = box.getSize(new T.Vector3())
    const scale = 1 / Math.max(size.x, size.y, size.z)
    this.mesh = new T.Group()
    const normalized = new T.Group()
    normalized.scale.setScalar(scale)
    normalized.position.copy(center).multiplyScalar(-scale)
    normalized.add(model)
    this.mesh.add(normalized)
    this.scene.add(this.mesh)
    this.size = size.multiplyScalar(scale).toArray()
    this.place()
    if (this.host.parentElement.classList.contains('night')) this.materials.wire.color.set(0xc4d5ee)
    this.setMode(this.mode)
  }
  place() {
    this.mesh.updateMatrixWorld(true)
    const size = this.size
    this.shadow.position.y = -size[1] * 0.5 - 0.002
    updateShadow(this.shadow, this.mesh, size)
    this.grid.position.y = this.shadow.position.y - 0.001
    this.home()
  }
  turn(axis) {
    if (!this.mesh) return
    const j = 'xyz'.indexOf(axis),
      a = (j + 1) % 3,
      b = (j + 2) % 3
    this.mesh.rotateOnWorldAxis(new T.Vector3().setComponent(j, 1), Math.PI / 2)
    ;[this.size[a], this.size[b]] = [this.size[b], this.size[a]]
    this.place()
  }
  lighting(value = this.power, rig = this.rig, angle = this.angle) {
    this.rig = rig
    this.angle = angle
    this.power = value
    setLight(this.scene, rig, angle, value, this.reflector, this.shine || 0)
    this.invalidate()
  }
  background(color) {
    const dark = color === '#232a38'
    this.host.parentElement.classList.toggle('night', dark)
    this.host.parentElement.style.background =
      'radial-gradient(ellipse at 50% 40%,' +
      (dark ? '#424f65' : color === '#e9ebef' ? '#fafbfc' : color) +
      ',' +
      color +
      ')'
    this.scene.fog.color.set(color)
    this.materials?.wire.color.set(dark ? 0xc4d5ee : 0x283c57)
    this.invalidate()
  }
  face(i) {
    if (!this.mesh) return
    this.orbit.target.set(0, 0, 0)
    const [x, y, z] = this.size
    const length =
      (Math.max([x, x, z, z, x, x][i] / this.camera.aspect, [y, y, y, y, z, z][i]) *
        2.55 *
        Math.tan((31 * Math.PI) / 360)) /
        Math.tan((this.camera.fov * Math.PI) / 360) +
      [z, z, x, x, y, y][i] * 0.5
    this.camera.position
      .fromArray(
        [
          [0, 0, 1],
          [0, 0, -1],
          [-1, 0, 0],
          [1, 0, 0],
          [0, 1, 0.0001],
          [0, -1, 0.0001],
        ][i]
      )
      .multiplyScalar(length)
    this.orbit.update()
    this.invalidate()
  }
  renderStill(camera, w, h) {
    const r = this.renderer
    const old = r.getSize(new T.Vector2()),
      scale = r.getPixelRatio()
    const grid = this.grid.visible,
      shadow = this.shadow.visible
    this.grid.visible = this.shadow.visible = false
    const out = canvas(w, h)
    try {
      r.setPixelRatio(1)
      r.setSize(w, h, false)
      r.render(this.scene, camera)
      out.getContext('2d').drawImage(r.domElement, 0, 0)
      return out
    } finally {
      r.setPixelRatio(scale)
      r.setSize(old.x, old.y)
      this.grid.visible = grid
      this.shadow.visible = shadow
      this.invalidate()
    }
  }
  async snapshot() {
    const a = this.camera.aspect
    const c = this.renderStill(
      this.camera,
      Math.round(2000 * Math.min(a, 1)),
      Math.round(2000 * Math.min(1 / a, 1))
    )
    return new Promise((resolve) => c.toBlob(resolve, 'image/png'))
  }
  comparison(i, scale, mode) {
    const extent = 512 / scale
    const cam = new T.OrthographicCamera(-extent, extent, extent, -extent, 0.01, 10)
    const [x, y, z] = [
      [0, 0, 1],
      [0, 0, -1],
      [-1, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
    ][i]
    cam.position.set(2 * x, 2 * y, 2 * z)
    cam.up.set(0, y ? 0 : 1, -y)
    cam.lookAt(0, 0, 0)
    const old = this.mode
    try {
      this.setMode(mode)
      return this.renderStill(cam, 1024, 1024)
    } finally {
      this.setMode(old)
    }
  }
  captureViews(withDepth = false) {
    const old = this.mode
    this.setMode('texture')
    const camera = new T.OrthographicCamera(-0.56, 0.56, 0.56, -0.56, 0.01, 10)
    try {
      return [
        [0, 0, 1],
        [0, 0, -1],
        [-1, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
      ].map(([x, y, z]) => {
        const extent = Math.max(0.001, this.size[x ? 0 : y ? 1 : 2])
        camera.near = 2 - extent * 0.5001
        camera.far = 2 + extent * 0.5001
        camera.updateProjectionMatrix()
        camera.position.set(2 * x, 2 * y, 2 * z)
        camera.up.set(0, y ? 0 : 1, -y)
        camera.lookAt(0, 0, 0)
        const w = 1024,
          h = 1024
        const c = this.renderStill(camera, w, h),
          rgba = c.getContext('2d').getImageData(0, 0, w, h).data
        const mask = new Uint8Array(w * h)
        for (let j = 0; j < mask.length; j++) mask[j] = +(rgba[4 * j + 3] >= 128)
        let surface
        if (withDepth) {
          const mat = new T.MeshDepthMaterial({
            depthPacking: T.BasicDepthPacking,
            side: T.DoubleSide,
            toneMapped: false,
          })
          this.scene.overrideMaterial = mat
          try {
            const values = this.renderStill(camera, w, h).getContext('2d').getImageData(0, 0, w, h).data
            surface = mask.map((bit, k) => (bit ? Math.round((values[4 * k] * 254) / 255) + 1 : 0))
          } finally {
            this.scene.overrideMaterial = null
            mat.dispose()
          }
        }
        return { w, h, rgba, mask, surface, threshold: 38, mode: 'alpha' }
      })
    } finally {
      this.setMode(old)
    }
  }
  async export(format, mm = 1000) {
    if (format === 'png') return this.snapshot()
    const mesh = this.mesh.clone()
    const copies = []
    mesh.traverse((o) => {
      if (o.isMesh) copies.push(o)
    })
    let i = 0
    for (const original of this.originals.values()) {
      const obj = copies[i++]
      obj.material = original
      if (this.surface?.overlay && obj.geometry === this.surface.overlay)
        obj.geometry = this.surface.buffer
      if (obj.userData.fibers) {
        obj.visible = true
        if (format !== 'glb') obj.removeFromParent()
      }
    }
    mesh.scale.setScalar(format === 'stl' ? mm : mm / 1000)
    mesh.updateMatrixWorld(true)
    if (format === 'obj') return new Blob([new OBJExporter().parse(mesh)], { type: 'text/plain' })
    if (format === 'stl')
      return new Blob([new STLExporter().parse(mesh, { binary: true })], { type: 'model/stl' })
    return new Blob([await new GLTFExporter().parseAsync(mesh, { binary: true })], {
      type: 'model/gltf-binary',
    })
  }
}
