# Jugador de Sport Deggy a partir del maniquí de Mixamo + 18 animaciones.
# Uso (sin abrir Blender):
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python herramientas/blender/jugador_mixamo.py
# Sale public/modelos/jugador.glb (cuerpo con ropa por zonas + cabeza/pelos/barbas del modelo anterior + animaciones)
# y herramientas/blender/jugador_mixamo.blend para revisarlo.
import bpy, bmesh, os, io, math, contextlib
import numpy as np
from mathutils import Vector, Matrix

RAIZ = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')) if '__file__' in globals() else r'D:\dlp_project\dlp_project\dlc_juegos\pichanga-pro'
MIXAMO = os.path.join(RAIZ, 'assets', 'mixamo')
SALIDA = os.environ.get('JUGADOR_SALIDA') or os.path.join(RAIZ, 'public', 'modelos', 'jugador.glb')
BLEND = os.environ.get('JUGADOR_BLEND') or os.path.join(RAIZ, 'herramientas', 'blender', 'jugador_mixamo.blend')
CABEZA_VIEJA = os.path.join(RAIZ, 'herramientas', 'respaldo', 'jugador_v3.glb')  # cabeza con UV de la cara, 13 peinados y 4 barbas

# archivo de Mixamo -> nombre del clip en el juego
ANIMS = {
    'Idle.fbx': 'idle', 'Idle2.fbx': 'idle_2', 'Idle3.fbx': 'idle_3', 'Idle4.fbx': 'idle_4',
    'Offensive Idle.fbx': 'listo', 'Kneeling Idle.fbx': 'rodillas',
    'Running.fbx': 'correr', 'Running Right Turn.fbx': 'correr_giro', 'Strike Foward Jog.fbx': 'tiro_trotando',
    'Kick Soccerball.fbx': 'patada', 'Soccer Penalty Kick.fbx': 'penal', 'Kick Up Soccerball.fbx': 'levantar',
    'Scissor Kick.fbx': 'chalaca',
    'Header.fbx': 'cabezazo', 'Soccer Header.fbx': 'cabezazo_2', 'Header Soccerball.fbx': 'cabezazo_3', 'Header Soccerball1.fbx': 'cabezazo_4',
    'Goalkeeper Drop Kick.fbx': 'arquero_saque', 'Walking (1).fbx': 'caminar', 'Jog Backward.fbx': 'trote_atras',
    'Jumping Rope.fbx': 'saltito', 'Jumping.fbx': 'salto', 'Happy.fbx': 'feliz',
    'Happy Hand Gesture.fbx': 'gesto', 'Happy Hand Gesture2.fbx': 'gesto_2',
}

# cortes de la ropa (metros, maniquí de 1,77 m mirando a -Y)
Z_CUELLO = 1.472     # borde del cuello de la camiseta
Z_CAMISETA = 0.925   # basta de la camiseta
Z_SHORT = 0.655      # basta del short (medio muslo)
Z_MEDIA = 0.475      # puño de la media (bajo la rodilla)
Z_BOTIN = 0.105      # borde del chimpún
X_MANGA = 0.355      # fin de la manga
Z_CORTE_CABEZA = 1.555  # de aquí para arriba manda la cabeza del juego

# cabeza del juego sobre el hueso Head (ejes de Three: x ancho, y alto, z profundidad)
CABEZA_ESC = (0.74, 0.94, 0.77)   # factor sobre las medidas de cada tipo de rostro (antes 0.84 parejo)
CABEZA_POS = (0.0, 0.091, 0.02)

P = 'mixamorig1:'


def callado(f, *a, **k):
    with contextlib.redirect_stdout(io.StringIO()):
        return f(*a, **k)


def limpiar():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for col in (bpy.data.meshes, bpy.data.armatures, bpy.data.actions, bpy.data.materials, bpy.data.images):
        for d in list(col):
            col.remove(d)


def importar_fbx(nombre):
    antes = set(bpy.data.objects)
    acc_antes = set(bpy.data.actions)
    callado(bpy.ops.import_scene.fbx, filepath=os.path.join(MIXAMO, nombre))
    nuevos = [o for o in bpy.data.objects if o not in antes]
    acciones = [a for a in bpy.data.actions if a not in acc_antes]
    return nuevos, acciones


def activar(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


# ---------------------------------------------------------------- cuerpo
def base():
    nuevos, acciones = importar_fbx('maniqui.fbx')
    for a in acciones:
        bpy.data.actions.remove(a)
    arm = next(o for o in nuevos if o.type == 'ARMATURE')
    cuerpo = next(o for o in nuevos if o.type == 'MESH')
    # Mixamo viene en centímetros con el objeto girado 90°: se deja todo en metros y sin giro
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    cuerpo.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    arm.name = 'Esqueleto'
    arm.data.name = 'esqueleto'
    cuerpo.name = 'Cuerpo'
    cuerpo.data.name = 'cuerpo'
    if arm.animation_data:
        arm.animation_data.action = None
    return arm, cuerpo


def rol_hueso(n):
    n = n.replace(P, '')
    if 'Hand' in n: return 'mano'
    if 'ForeArm' in n: return 'antebrazo'
    if n.endswith('Arm'): return 'brazo'
    if 'Shoulder' in n: return 'hombro'
    if n.startswith(('Head', 'Neck')): return 'cabeza'
    if 'UpLeg' in n: return 'muslo'
    if n.endswith('Leg'): return 'pierna'
    if 'Foot' in n or 'Toe' in n: return 'pie'
    return 'tronco'


MATS = ['piel', 'camiseta', 'manga', 'brazo', 'mano', 'short', 'medias', 'detalle', 'botin', 'suela', 'acento']
COLORES = {'piel': (0.78, 0.55, 0.42), 'camiseta': (0.85, 0.12, 0.1), 'manga': (0.85, 0.12, 0.1), 'brazo': (0.78, 0.55, 0.42),
           'mano': (0.78, 0.55, 0.42), 'short': (0.95, 0.95, 0.95), 'medias': (0.85, 0.12, 0.1), 'detalle': (0.95, 0.95, 0.95),
           'botin': (0.05, 0.05, 0.05), 'suela': (0.9, 0.9, 0.9), 'acento': (0.95, 0.45, 0.05)}


def materiales(cuerpo):
    me = cuerpo.data
    me.materials.clear()
    for n in MATS:
        m = bpy.data.materials.new(n)  # Three cambia cada material por nombre
        m.diffuse_color = (*COLORES[n], 1)
        m.use_nodes = True
        bsdf = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value = (*COLORES[n], 1)
        bsdf.inputs['Roughness'].default_value = 0.85
        me.materials.append(m)


def cortar(bm, co, no, filtro=None):
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    if filtro:
        caras = [f for f in bm.faces if filtro(f.calc_center_median())]
        ed = {e for f in caras for e in f.edges}
        ve = {v for f in caras for v in f.verts}
        geom = list(ve) + list(ed) + caras
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)


def chuteras(bm, dl, idx):
    # botín de verdad: suela con canto, tapones y pasadores; cada vértice nuevo copia los pesos del pie más cercano
    from mathutils import kdtree, geometry
    ids_pie = {idx[n] for n in ('botin', 'acento', 'suela')}
    for s in (-1, 1):
        vs = [v for v in bm.verts if v.co.z < Z_BOTIN + 0.001 and v.co.x * s > 0.05 and v[dl]
              and any(f.material_index in ids_pie for f in v.link_faces)]
        kd = kdtree.KDTree(len(vs))
        for i, v in enumerate(vs):
            kd.insert(v.co, i)
        kd.balance()

        def solido(abajo, arriba, mat, tapa_abajo=True):
            a = [bm.verts.new(p) for p in abajo]
            b = [bm.verts.new(p) for p in arriba]
            for nv in a + b:
                for g, w in vs[kd.find(nv.co)[1]][dl].items():
                    nv[dl][g] = w
            n = len(a)
            caras = [bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
            caras.append(bm.faces.new(b))
            if tapa_abajo:
                caras.append(bm.faces.new(list(reversed(a))))
            for f in caras:
                f.material_index = idx[mat]
            return caras

        # suela: contorno de la planta (casco convexo) con un canto que sobresale
        pts = [(v.co.x, v.co.y) for v in vs if v.co.z < 0.03]
        casco = [Vector(pts[i]) for i in geometry.convex_hull_2d(pts)]
        area = sum(casco[i].x * casco[i - 1].y - casco[i - 1].x * casco[i].y for i in range(len(casco)))
        if area > 0:  # anillos en sentido antihorario visto desde arriba
            casco.reverse()
        cen = sum(casco, Vector((0, 0))) / len(casco)
        casco = [p + (p - cen).normalized() * 0.005 for p in casco]
        solido([Vector((p.x, p.y, -0.003)) for p in casco], [Vector((p.x, p.y, 0.017)) for p in casco], 'suela')

        def ancho(y):
            xs = []
            for i in range(len(casco)):
                p, q = casco[i - 1], casco[i]
                if (p.y - y) * (q.y - y) <= 0 and p.y != q.y:
                    xs.append(p.x + (q.x - p.x) * (y - p.y) / (q.y - p.y))
            return min(xs), max(xs)

        # tapones: 4 adelante, 1 al medio y 2 en el talón (punta = -y)
        ymin, ymax = min(p.y for p in casco), max(p.y for p in casco)
        largo = ymax - ymin
        tapones = []
        for fy, cols in ((0.13, (0.27, 0.73)), (0.32, (0.25, 0.75)), (0.5, (0.5,)), (0.82, (0.3, 0.7))):
            y = ymin + largo * fy
            x0, x1 = ancho(y)
            tapones += [(x0 + (x1 - x0) * fx, y) for fx in cols]
        for x, y in tapones:
            anillo = [(math.cos(a), math.sin(a)) for a in (2 * math.pi * k / 8 for k in range(8))]
            solido([Vector((x + c * 0.0055, y + d * 0.0055, -0.016)) for c, d in anillo],
                   [Vector((x + c * 0.0075, y + d * 0.0075, -0.002)) for c, d in anillo], 'suela')

        # pasadores sobre el empeine, cruzados y siguiendo la pendiente
        for y in (-0.088, -0.07, -0.052, -0.034):
            cerca = [v for v in vs if abs(v.co.y - y) < 0.007]
            if not cerca:
                continue
            zt = max(v.co.z for v in cerca)
            arriba = [v for v in cerca if v.co.z > zt - 0.004]
            p = sum((v.co for v in arriba), Vector()) / len(arriba)
            n = sum((v.normal for v in arriba), Vector()).normalized()
            ex = (Vector((1, 0, 0)) - n * n.x).normalized()
            ey = n.cross(ex)
            esq = [ex * -0.016 + ey * -0.0028, ex * 0.016 + ey * -0.0028, ex * 0.016 + ey * 0.0028, ex * -0.016 + ey * 0.0028]
            solido([p + n * 0.0005 + e for e in esq], [p + n * 0.004 + e for e in esq], 'acento', tapa_abajo=False)


def ropa(cuerpo, arm):
    me = cuerpo.data
    nombres = {g.index: g.name for g in cuerpo.vertex_groups}
    bm = bmesh.new()
    bm.from_mesh(me)
    # sacar la cabeza del maniquí (la del juego tiene cara, pelo y barba)
    # corte inclinado: más bajo adelante (bajo la quijada) y más alto atrás (nuca), con borde limpio
    n_corte = Vector((0, -0.42, 1)).normalized()
    p_corte = Vector((0, 0, Z_CORTE_CABEZA - 0.005))
    cortar(bm, p_corte, n_corte, lambda c: abs(c.x) < 0.14 and c.z > 1.45)
    borrar = [v for v in bm.verts if abs(v.co.x) < 0.14 and v.co.z > 1.45 and (v.co - p_corte).dot(n_corte) > 1e-5]
    bmesh.ops.delete(bm, geom=borrar, context='VERTS')
    # cortes rectos donde cambia la ropa (los pesos se interpolan en el corte)
    for z in (Z_CAMISETA, Z_SHORT, Z_SHORT + 0.022, Z_MEDIA, Z_MEDIA - 0.03, Z_BOTIN):
        cortar(bm, (0, 0, z), (0, 0, 1), lambda c: abs(c.x) < 0.3)
    for s in (-1, 1):
        for x in (X_MANGA, X_MANGA - 0.022):
            cortar(bm, (s * x, 0, 0), (1, 0, 0), lambda c: c.z > 1.2 and abs(c.x) > 0.25)
    for z in (Z_CUELLO, Z_CUELLO - 0.014):
        cortar(bm, (0, 0, z), (0, 0, 1), lambda c: abs(c.x) < 0.1 and c.z > 1.38)
    dl = bm.verts.layers.deform.verify()

    def rol_cara(f):
        votos = {}
        for v in f.verts:
            d = v[dl]
            if not d:
                continue
            gi, w = max(d.items(), key=lambda t: t[1])
            r = rol_hueso(nombres[gi])
            votos[r] = votos.get(r, 0) + w
        return max(votos, key=votos.get) if votos else 'tronco'

    idx = {n: i for i, n in enumerate(MATS)}
    for f in bm.faces:
        c = f.calc_center_median()
        r = rol_cara(f)
        ax = abs(c.x)
        if r == 'mano':
            m = 'mano'
        elif r in ('antebrazo', 'brazo', 'hombro') and ax > 0.2:
            m = 'brazo' if ax > X_MANGA else ('detalle' if ax > X_MANGA - 0.022 else 'manga')
        elif c.z > Z_CUELLO and ax < 0.1:
            m = 'piel'  # cuello
        elif c.z > Z_CAMISETA:
            m = 'detalle' if (c.z > Z_CUELLO - 0.014 and ax < 0.1) else 'camiseta'
        elif c.z > Z_SHORT:
            m = 'detalle' if c.z < Z_SHORT + 0.022 else 'short'
        elif c.z > Z_MEDIA:
            m = 'piel'
        elif c.z > Z_BOTIN:
            m = 'detalle' if c.z > Z_MEDIA - 0.03 else 'medias'
        else:
            m = 'suela' if (c.z < 0.022 and f.normal.z < -0.3) else 'botin'
        f.material_index = idx[m]

    # la tela no marca músculos: se alisa y se separa un poco del cuerpo
    def suavizar_inflar(mats, veces, sep, ensanche=None):
        ids = {idx[n] for n in mats}
        vs = [v for v in bm.verts if v.link_faces and all(f.material_index in ids for f in v.link_faces)]
        for _ in range(veces):
            bmesh.ops.smooth_vert(bm, verts=vs, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update()
        for v in vs:
            d = sep(v) if callable(sep) else sep
            v.co += v.normal * d

    suavizar_inflar(['camiseta'], 8, 0.012)
    suavizar_inflar(['manga'], 4, 0.014)
    # short holgado: más suelto abajo (basta) que en la cintura
    suavizar_inflar(['short'], 6, lambda v: 0.014 + 0.016 * max(0.0, min(1.0, (Z_CAMISETA - v.co.z) / (Z_CAMISETA - Z_SHORT))))
    suavizar_inflar(['medias'], 2, 0.004)
    # el pie pelado pasa a ser horma de botín: se alisan los dedos y se engrosa
    suavizar_inflar(['botin', 'acento', 'suela'], 10, 0.007)
    # punta redonda: borra los surcos de los dedos sin encoger la horma
    ids_pie = {idx['botin'], idx['acento'], idx['suela']}
    punta = [v for v in bm.verts if v.co.y < -0.02 and v.co.z < 0.07 and v.link_faces
             and all(f.material_index in ids_pie for f in v.link_faces)]
    for _ in range(20):
        bmesh.ops.smooth_vert(bm, verts=punta, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in punta:
        v.co += v.normal * 0.003
    chuteras(bm, dl, idx)
    bm.to_mesh(me)
    bm.free()
    me.update()
    for p in me.polygons:
        p.use_smooth = True

    # UV: solo la camiseta lleva textura (número, apellido, escudo). Frente u=0.5, costados 0.25/0.75, v=1 en el cuello
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name='UVMap')
    cam = idx['camiseta']
    yc = -0.01
    for p in me.polygons:
        q = []
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if p.material_index == cam:
                q.append([0.5 + math.atan2(co.x, -(co.y - yc)) / (2 * math.pi), (co.z - Z_CAMISETA) / (Z_CUELLO - Z_CAMISETA)])
            else:
                q.append([0.5, 0.5])
        if p.material_index == cam and max(a for a, _ in q) - min(a for a, _ in q) > 0.5:
            for a in q:
                if a[0] < 0.5:
                    a[0] += 1
        for li, a in zip(p.loop_indices, q):
            uv.data[li].uv = a


def cabeza_y_pelos(arm):
    # la cabeza modelada del jugador anterior (UV esférica de la cara + peinados + barbas)
    antes = set(bpy.data.objects)
    callado(bpy.ops.import_scene.gltf, filepath=CABEZA_VIEJA)
    nuevos = [o for o in bpy.data.objects if o not in antes]
    quedan = []
    for o in nuevos:
        base = o.name.split('.')[0]
        if base == 'Cabeza' or base.startswith(('pelo_', 'barba_')):
            o.parent = None
            quedan.append(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in quedan:
        o.name = o.name.split('.')[0]
    # vista previa en Blender: cabeza puesta como la pone el juego (el juego igual la recoloca)
    head = arm.data.bones[P + 'Head']
    hz = (arm.matrix_world @ head.head_local)
    e0 = (0.118, 0.142, 0.13)  # rostro ovalado
    esc = (e0[0] * CABEZA_ESC[0], e0[2] * CABEZA_ESC[2], e0[1] * CABEZA_ESC[1])  # Three (x, y, z) -> Blender (x, z, y)
    for o in quedan:
        o.location = (hz.x + CABEZA_POS[0], hz.y - CABEZA_POS[2], hz.z + CABEZA_POS[1])
        if o.name == 'Cabeza':
            o.scale = esc
        else:
            o.scale = esc  # los pelos están en unidades de la cabeza
        o.hide_set(not (o.name in ('Cabeza', 'pelo_corto')))
    arm['apose_grados'] = 90.0  # Mixamo viene en T: Three baja los brazos para las poses hechas a mano
    arm['cabeza_esc'] = list(CABEZA_ESC)
    arm['cabeza_pos'] = list(CABEZA_POS)
    return quedan


# ---------------------------------------------------------------- animaciones
def curvas(accion):
    out = []
    for capa in accion.layers:
        for tira in capa.strips:
            for cb in tira.channelbags:
                out.extend(cb.fcurves)
    return out


def animaciones(arm):
    hips = arm.data.bones[P + 'Hips']
    m3 = hips.matrix_local.to_3x3()
    # eje local de Hips que apunta hacia arriba: ese se conserva; los otros dos son el avance
    vertical = max(range(3), key=lambda i: abs((m3 @ Vector([1 if j == i else 0 for j in range(3)])).z))
    ad = arm.animation_data_create()
    hechas = []
    for archivo, nombre in ANIMS.items():
        if not os.path.exists(os.path.join(MIXAMO, archivo)):
            print('falta', archivo)
            continue
        nuevos, acciones = importar_fbx(archivo)
        brazo_anim = next(o for o in nuevos if o.type == 'ARMATURE')
        acc = brazo_anim.animation_data.action
        for o in nuevos:
            bpy.data.objects.remove(o, do_unlink=True)
        for a in acciones:
            if a is not acc:
                bpy.data.actions.remove(a)
        acc.name = nombre
        avance = 0.0
        for fc in curvas(acc):
            if not fc.data_path.endswith('location'):
                continue
            for k in fc.keyframe_points:  # centímetros -> metros
                k.co.y *= 0.01
                k.handle_left.y *= 0.01
                k.handle_right.y *= 0.01
            if fc.data_path == f'pose.bones["{P}Hips"].location' and fc.array_index != vertical:
                kp = fc.keyframe_points
                if len(kp) > 1:
                    t0, v0 = kp[0].co
                    t1, v1 = kp[-1].co
                    avance = max(avance, abs(v1 - v0))
                    # se quita el desplazamiento: corre en el sitio, el juego lo mueve
                    for k in kp:
                        r = (v1 - v0) * (k.co.x - t0) / (t1 - t0)
                        k.co.y -= r
                        k.handle_left.y -= r
                        k.handle_right.y -= r
            fc.update()
        acc.use_fake_user = True
        pista = ad.nla_tracks.new()
        pista.name = nombre
        tira = pista.strips.new(nombre, int(acc.frame_range[0]), acc)
        if acc.slots:
            try:
                tira.action_slot = acc.slots[0]
            except Exception as e:
                print('slot', nombre, e)
        pista.mute = True
        hechas.append((nombre, int(acc.frame_range[1] - acc.frame_range[0]), round(avance, 2)))
    brazos_quietos(arm, 'saltito', 'idle')
    ad.action = None
    for h in hechas:
        print('anim', h)
    return hechas


# "Jumping Rope" sin la cuerda: se quedan los saltitos de las piernas y los brazos toman la postura de "idle"
def brazos_quietos(arm, destino, origen):
    a = bpy.data.actions.get(destino)
    b = bpy.data.actions.get(origen)
    if not a or not b:
        return
    fuente = {(fc.data_path, fc.array_index): fc for fc in curvas(b)}
    f0 = b.frame_range[0]
    n = 0
    for fc in curvas(a):
        hueso = fc.data_path.split('"')[1] if '"' in fc.data_path else ''
        if not any(x in hueso for x in ('Shoulder', 'Arm', 'Hand')):
            continue
        src = fuente.get((fc.data_path, fc.array_index))
        if not src:
            continue
        v = src.evaluate(f0)
        for k in fc.keyframe_points:
            k.co.y = v
            k.handle_left.y = v
            k.handle_right.y = v
        fc.update()
        n += 1
    print('brazos quietos', destino, n, 'curvas')


# ---------------------------------------------------------------- exportar
def exportar_glb(arm, cuerpo, piezas):
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in [arm, cuerpo] + piezas:
        o.hide_set(False)  # un objeto oculto no se exporta
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    callado(bpy.ops.export_scene.gltf, filepath=SALIDA, export_format='GLB', use_selection=True, export_skins=True,
            export_animations=True, export_animation_mode='ACTIONS', export_anim_single_armature=True,
            export_reset_pose_bones=True, export_optimize_animation_size=True, export_force_sampling=True,
            export_apply=False, export_yup=True, export_texcoords=True, export_normals=True, export_extras=True,
            export_image_format='NONE')
    print('exportado', SALIDA, os.path.getsize(SALIDA), 'bytes')
    for o in piezas:
        o.hide_set(not (o.name in ('Cabeza', 'pelo_corto')))


def construir(exportar=True, anims=True):
    limpiar()
    arm, cuerpo = base()
    materiales(cuerpo)
    ropa(cuerpo, arm)
    piezas = cabeza_y_pelos(arm)
    if anims:
        animaciones(arm)
    print('cuerpo: caras', len(cuerpo.data.polygons))
    if exportar:
        exportar_glb(arm, cuerpo, piezas)
    return arm, cuerpo, piezas


def purgar():
    # las 18 importaciones dejan mallas, materiales y texturas sueltas: fuera antes de guardar
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    for col in (bpy.data.meshes, bpy.data.materials, bpy.data.armatures):
        for d in list(col):
            if d.users == 0:
                col.remove(d)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)


if __name__ == '__main__' and bpy.app.background:
    construir()
    purgar()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    print('guardado', BLEND)
