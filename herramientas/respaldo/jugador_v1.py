# Arma en Blender el cuerpo del jugador (sin cabeza) con esqueleto y lo exporta a public/modelos/jugador.glb.
# Uso desde el MCP de Blender: exec(open(r'.../herramientas/blender/jugador.py', encoding='utf-8').read())
# Ejes de Blender: Z arriba, frente -Y. x negativo = lado "L" del juego (hL, mL...).
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

RAIZ = r'D:/dlp_project/dlp_project/dlc_juegos/pichanga-pro'
SALIDA = os.path.join(RAIZ, 'public', 'modelos', 'jugador.glb')
SLOTS = ['camiseta', 'manga', 'short', 'medias', 'piel', 'brazo', 'mano', 'detalle', 'botin', 'suela', 'acento']
IDX = {s: i for i, s in enumerate(SLOTS)}
COL = {'camiseta': (0.85, 0.1, 0.1), 'manga': (0.75, 0.08, 0.08), 'short': (0.95, 0.95, 0.95), 'medias': (0.85, 0.1, 0.1),
       'piel': (0.6, 0.4, 0.28), 'brazo': (0.6, 0.4, 0.28), 'mano': (0.55, 0.36, 0.25), 'detalle': (1, 0.85, 0.1),
       'botin': (0.05, 0.05, 0.05), 'suela': (0.9, 0.9, 0.9), 'acento': (1, 0.5, 0.1)}

# Alturas de los cortes de la ropa
Z_CUELLO, Z_CAMISETA, Z_SHORT, Z_RODILLA_PIEL, Z_MANGA, Z_MUNECA = 1.58, 0.955, 0.64, 0.47, 1.27, 1.0

# Articulaciones (iguales a las del modelo de Three.js para que las poses no cambien)
HUESOS = {
    'cadera': ((0, 0, 0.95), (0, 0, 1.0), None),
    'torso': ((0, 0, 1.0), (0, 0, 1.62), 'cadera'),
    'cabeza': ((0, 0, 1.66), (0, 0, 1.82), 'torso'),
}
for s, L in ((-1, 'L'), (1, 'R')):
    HUESOS['h' + L] = ((s * 0.25, 0, 1.5), (s * 0.25, 0, 1.23), 'torso')
    HUESOS['c' + L] = ((s * 0.25, 0, 1.23), (s * 0.25, 0, 0.96), 'h' + L)
    HUESOS['mano' + L] = ((s * 0.25, 0, 0.96), (s * 0.25, 0, 0.86), 'c' + L)
    HUESOS['m' + L] = ((s * 0.105, 0, 0.87), (s * 0.105, 0, 0.44), 'cadera')
    HUESOS['r' + L] = ((s * 0.105, 0, 0.44), (s * 0.105, 0, 0.04), 'm' + L)


def limpiar():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for col in (bpy.data.meshes, bpy.data.armatures):
        for d in list(col):
            col.remove(d)


def materiales():
    for s in SLOTS:
        m = bpy.data.materials.get(s) or bpy.data.materials.new(s)
        m.use_nodes = True
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value = (*COL[s], 1)
        bsdf.inputs['Roughness'].default_value = 0.85


def con_slots(me):
    me.materials.clear()
    for s in SLOTS:
        me.materials.append(bpy.data.materials[s])


def activar(ob):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)


def grafo(nombre, verts, edges):
    me = bpy.data.meshes.new(nombre)
    me.from_pydata([p for p, _ in verts], edges, [])
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    ob.modifiers.new('Skin', 'SKIN')
    for i, (_, r) in enumerate(verts):
        me.skin_vertices[0].data[i].radius = r
    me.skin_vertices[0].data[0].use_root = True
    ob.modifiers.new('Sub', 'SUBSURF').levels = 2
    activar(ob)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    con_slots(me)
    return ob


def grafo_cuerpo():
    V = [((0, 0, 0.92), (0.205, 0.15)), ((0, 0, 1.06), (0.18, 0.135)), ((0, 0, 1.28), (0.21, 0.16)),
         ((0, 0, 1.44), (0.215, 0.15)), ((0, 0, 1.56), (0.085, 0.08)), ((0, 0, 1.70), (0.072, 0.072))]
    E = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5)]
    for s in (-1, 1):
        b = len(V)
        V += [((s * 0.10, 0, 0.84), (0.13, 0.13)), ((s * 0.105, 0, 0.66), (0.115, 0.115)), ((s * 0.105, 0, 0.44), (0.08, 0.083)),
              ((s * 0.105, 0.015, 0.30), (0.085, 0.09)), ((s * 0.105, 0, 0.10), (0.055, 0.055))]
        E += [(0, b), (b, b + 1), (b + 1, b + 2), (b + 2, b + 3), (b + 3, b + 4)]
    return grafo('g_cuerpo', V, E)


def grafo_brazo(s):
    V = [((s * 0.16, 0, 1.45), (0.065, 0.065)), ((s * 0.22, 0, 1.46), (0.07, 0.068)), ((s * 0.25, 0, 1.36), (0.068, 0.066)),
         ((s * 0.25, 0, 1.23), (0.06, 0.06)), ((s * 0.25, -0.005, 1.12), (0.06, 0.055)), ((s * 0.25, 0, 0.985), (0.044, 0.04)),
         ((s * 0.25, 0, 0.92), (0.056, 0.03)), ((s * 0.25, 0, 0.87), (0.04, 0.025))]
    return grafo('g_brazo%+d' % s, V, [(i, i + 1) for i in range(len(V) - 1)])


def vestir(ob, es_brazo):
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    cortes = (Z_MANGA, Z_MUNECA) if es_brazo else (Z_CUELLO, Z_CAMISETA, Z_SHORT, Z_RODILLA_PIEL)
    for z in cortes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
    bm.normal_update()

    def zona(c):
        z = c.z
        if es_brazo:
            return 'manga' if z > Z_MANGA else ('brazo' if z > Z_MUNECA else 'mano')
        if z >= Z_CUELLO: return 'piel'
        if z >= Z_CAMISETA: return 'camiseta'
        if z >= Z_SHORT: return 'short'
        if z >= Z_RODILLA_PIEL: return 'piel'
        return 'medias'

    for f in bm.faces:
        f.material_index = IDX[zona(f.calc_center_median())]
        f.smooth = True
    # la ropa se separa un poco del cuerpo; la camiseta cae suelta y el short se abre abajo
    desp = {}
    for v in bm.verts:
        ms = {SLOTS[f.material_index] for f in v.link_faces}
        d = 0.0
        if ms & {'camiseta', 'manga'}: d = 0.012 if 'camiseta' in ms else 0.008
        if 'camiseta' in ms and v.co.z < 1.02: d = 0.012 + (1.02 - v.co.z) * 0.2
        if 'manga' in ms and v.co.z < 1.34: d = 0.012 + (1.34 - v.co.z) * 0.12
        if 'short' in ms: d = max(d, 0.016 + max(0, 0.76 - v.co.z) * 0.1)
        if 'medias' in ms and v.co.z > 0.12: d = max(d, 0.004)
        if d: desp[v] = v.normal.copy() * d
    for v, dv in desp.items():
        v.co += dv
    bm.to_mesh(me)
    bm.free()


def aro(nombre, centro, rx, ry, grosor, mat):
    # anillo horizontal (cuello, puños, bastas, banda de la media)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=False, radius=1, segments=20)
    ext = bmesh.ops.extrude_edge_only(bm, edges=bm.edges[:])
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]:
        v.co.z += grosor
    for v in bm.verts:
        v.co.x *= rx
        v.co.y *= ry
        v.co += Vector(centro)
    for f in bm.faces:
        f.material_index = IDX[mat]
        f.smooth = True
    me = bpy.data.meshes.new(nombre)
    con_slots(me)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    return ob


def medida(obs, z, lado=0, margen=0.006):
    # centro y radios de la malla a una altura (lado -1/1 filtra por x)
    pts = []
    for ob in obs:
        for v in ob.data.vertices:
            if abs(v.co.z - z) < margen and (lado == 0 or v.co.x * lado > 0.02):
                pts.append(v.co)
    xs = [p.x for p in pts]; ys = [p.y for p in pts]
    c = Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, z))
    return c, (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


def caja_redonda(nombre, centro, tam, mat, nivel=2, punta=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        if punta and v.co.y < 0:  # adelante (-Y) más angosto y bajo: punta del chimpún
            v.co.x *= (1 - punta)
            if v.co.z > 0: v.co.z -= punta * 0.6
        v.co.x *= tam[0]; v.co.y *= tam[1]; v.co.z *= tam[2]
        v.co += Vector(centro)
    for f in bm.faces:
        f.material_index = IDX[mat]
        f.smooth = True
    me = bpy.data.meshes.new(nombre)
    con_slots(me)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    if nivel:
        activar(ob)
        ob.modifiers.new('Sub', 'SUBSURF').levels = nivel
        bpy.ops.object.modifier_apply(modifier='Sub')
    return ob


def chimpun(s):
    x = s * 0.105
    piezas = [
        caja_redonda('botin%+d' % s, (x, -0.04, 0.065), (0.15, 0.4, 0.15), 'botin', punta=0.3),
        caja_redonda('suela%+d' % s, (x, -0.04, 0.012), (0.12, 0.33, 0.03), 'suela', nivel=1),
        caja_redonda('franja%+d' % s, (x + s * 0.05, -0.03, 0.07), (0.02, 0.13, 0.04), 'acento', nivel=1),
    ]
    return piezas


# ---------- pesos (asignados a mano: más control que los automáticos)
def rampa(z, z0, z1):
    # 0 en z0, 1 en z1
    t = (z - z0) / (z1 - z0)
    return max(0.0, min(1.0, t))


def pesos_vertice(co, pieza):
    x, z = co.x, co.z
    L = 'L' if x < 0 else 'R'
    if pieza == 'brazo':
        t = rampa(z, 1.38, 1.48) * rampa(abs(x), 0.27, 0.17)  # raíz del hombro: sigue al torso
        k = rampa(z, 1.29, 1.17)  # codo
        m = rampa(z, 1.0, 0.95)  # muñeca
        return {'torso': t, 'h' + L: (1 - t) * (1 - k), 'c' + L: (1 - t) * k * (1 - m), 'mano' + L: (1 - t) * k * m}
    if pieza == 'pie':
        return {'r' + L: 1}
    # cuerpo
    if z >= 1.0:
        k = rampa(z, 0.98, 1.08)
        return {'cadera': 1 - k, 'torso': k}
    if z >= 0.44:
        lateral = min(1, abs(x) / 0.06)
        k = rampa(z, 0.93, 0.8) * lateral
        r = rampa(z, 0.5, 0.4)
        return {'cadera': (1 - k) * (1 - r), 'm' + L: k * (1 - r), 'r' + L: r}
    r = rampa(z, 0.5, 0.4)
    return {'m' + L: 1 - r, 'r' + L: r}


def asignar_pesos(ob, pieza):
    for n in HUESOS:
        if n not in ob.vertex_groups:
            ob.vertex_groups.new(name=n)
    for v in ob.data.vertices:
        for n, w in pesos_vertice(v.co, pieza).items():
            if w > 0.001:
                ob.vertex_groups[n].add([v.index], w, 'REPLACE')


def esqueleto():
    arm = bpy.data.armatures.new('Esqueleto')
    ob = bpy.data.objects.new('Esqueleto', arm)
    bpy.context.collection.objects.link(ob)
    activar(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (a, b, padre) in HUESOS.items():
        h = arm.edit_bones.new(n)
        h.head = a
        h.tail = b
        h.roll = 0
    for n, (_, _, padre) in HUESOS.items():
        if padre:
            arm.edit_bones[n].parent = arm.edit_bones[padre]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def uv_camiseta(ob):
    # proyección cilíndrica: frente u=0.5, costados 0.25/0.75, espalda en el borde; v=1 en el cuello
    me = ob.data
    uv = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    for p in me.polygons:
        us = []
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if p.material_index == IDX['camiseta']:
                u = 0.5 + math.atan2(co.x, -co.y) / (2 * math.pi)
                v = (co.z - Z_CAMISETA) / (Z_CUELLO - Z_CAMISETA)
            else:
                u, v = 0.5, 0.5
            us.append([u, v])
        if p.material_index == IDX['camiseta'] and max(u for u, _ in us) - min(u for u, _ in us) > 0.5:
            for q in us:
                if q[0] < 0.5: q[0] += 1
        for li, q in zip(p.loop_indices, us):
            uv.data[li].uv = q


def construir(exportar=True):
    limpiar()
    materiales()
    cuerpo = grafo_cuerpo(); vestir(cuerpo, False)
    brazos = [grafo_brazo(s) for s in (-1, 1)]
    for b in brazos: vestir(b, True)
    # ribetes de color "detalle"
    extras = []
    c, rx, ry = medida([cuerpo], Z_CUELLO + 0.004)
    extras.append(aro('cuello', c - Vector((0, 0, 0.012)), rx + 0.004, ry + 0.004, 0.024, 'detalle'))
    for s in (-1, 1):
        c, rx, ry = medida(brazos, Z_MANGA + 0.004, s)
        extras.append(aro('puno%+d' % s, c - Vector((0, 0, 0.002)), rx + 0.002, ry + 0.002, 0.022, 'detalle'))
        c, rx, ry = medida([cuerpo], Z_SHORT + 0.004, s)
        extras.append(aro('basta%+d' % s, c - Vector((0, 0, 0.002)), rx + 0.002, ry + 0.002, 0.02, 'detalle'))
        c, rx, ry = medida([cuerpo], Z_RODILLA_PIEL - 0.012, s)
        extras.append(aro('banda%+d' % s, c - Vector((0, 0, 0.012)), rx + 0.003, ry + 0.003, 0.022, 'detalle'))
    pies = [p for s in (-1, 1) for p in chimpun(s)]
    asignar_pesos(cuerpo, 'cuerpo')
    for b in brazos: asignar_pesos(b, 'brazo')
    for e in extras:
        asignar_pesos(e, 'brazo' if e.name.startswith('puno') else 'cuerpo')
    for p in pies: asignar_pesos(p, 'pie')
    activar(cuerpo)
    for o in brazos + extras + pies: o.select_set(True)
    bpy.ops.object.join()
    cuerpo.name = 'Cuerpo'
    cuerpo.data.name = 'cuerpo'
    uv_camiseta(cuerpo)
    arm = esqueleto()
    cuerpo.parent = arm
    mod = cuerpo.modifiers.new('Esqueleto', 'ARMATURE')
    mod.object = arm
    print('caras', len(cuerpo.data.polygons), 'vértices', len(cuerpo.data.vertices))
    if exportar:
        exportar_glb()


def exportar_glb():
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    for o in bpy.context.selected_objects: o.select_set(False)
    for n in ('Cuerpo', 'Esqueleto'): bpy.data.objects[n].select_set(True)
    bpy.ops.export_scene.gltf(filepath=SALIDA, export_format='GLB', use_selection=True, export_skins=True,
                              export_animations=False, export_apply=False, export_yup=True, export_texcoords=True,
                              export_normals=True)
    print('exportado', SALIDA, os.path.getsize(SALIDA), 'bytes')
