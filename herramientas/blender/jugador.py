# Arma en Blender el jugador (cuerpo con esqueleto + cabeza modelada) y lo exporta a public/modelos/jugador.glb.
# Uso desde el MCP de Blender:
#   ns = {}; exec(open(r'D:/dlp_project/dlp_project/dlc_juegos/pichanga-pro/herramientas/blender/jugador.py', encoding='utf-8').read(), ns); ns['construir']()
# Ejes de Blender: Z arriba, frente -Y. x negativo = lado "L" del juego (hL, mL...).
# Cada parte se arma con cortes de anatomía (anillos con forma propia) y se une; la ropa son prendas aparte.
import bpy, bmesh, math, os
from mathutils import Vector

RAIZ = r'D:/dlp_project/dlp_project/dlc_juegos/pichanga-pro'
SALIDA = os.path.join(RAIZ, 'public', 'modelos', 'jugador.glb')
SLOTS = ['camiseta', 'manga', 'short', 'medias', 'piel', 'brazo', 'mano', 'detalle', 'botin', 'suela', 'acento', 'cara', 'pelo']
IDX = {s: i for i, s in enumerate(SLOTS)}
COL = {'camiseta': (0.85, 0.1, 0.1), 'manga': (0.75, 0.08, 0.08), 'short': (0.95, 0.95, 0.95), 'medias': (0.85, 0.1, 0.1),
       'piel': (0.6, 0.4, 0.28), 'brazo': (0.6, 0.4, 0.28), 'mano': (0.55, 0.36, 0.25), 'detalle': (1, 0.85, 0.1),
       'botin': (0.05, 0.05, 0.05), 'suela': (0.9, 0.9, 0.9), 'acento': (1, 0.5, 0.1), 'cara': (0.62, 0.42, 0.3), 'pelo': (0.05, 0.035, 0.025)}

Z_CAMISETA, Z_CUELLO = 0.9, 1.585  # la textura de la camiseta va de la basta al cuello
N = 20  # puntos por anillo

# Postura en A: los brazos se modelan abiertos (como en los juegos); en Three se compensa para que las poses no cambien
APOSE = math.radians(16)
HOMBRO_Z = 1.5


def hombro(s):
    return Vector((s * 0.25, 0, HOMBRO_Z))


def dir_brazo(s):
    return Vector((s * math.sin(APOSE), 0, -math.cos(APOSE)))


def a_pose_punto(p, s):
    # lleva un punto del brazo recto (colgando) a la postura en A, girando en el hombro
    j = hombro(s)
    r = p - j
    t = s * APOSE
    return j + Vector((r.x * math.cos(t) - r.z * math.sin(t), r.y, r.x * math.sin(t) + r.z * math.cos(t)))


def a_pose(ob, s):
    for v in ob.data.vertices:
        v.co = a_pose_punto(v.co, s)


# Articulaciones (las de las piernas y el torso son las del modelo de Three.js; los brazos van en A)
HUESOS = {
    'cadera': ((0, 0, 0.95), (0, 0, 1.0), None),
    'torso': ((0, 0, 1.0), (0, 0, 1.62), 'cadera'),
    'cabeza': ((0, 0, 1.66), (0, 0, 1.82), 'torso'),
}
for s, L in ((-1, 'L'), (1, 'R')):
    _a = lambda z, s=s: tuple(a_pose_punto(Vector((s * 0.25, 0, z)), s))
    HUESOS['h' + L] = (_a(1.5), _a(1.23), 'torso')
    HUESOS['c' + L] = (_a(1.23), _a(0.96), 'h' + L)
    HUESOS['mano' + L] = (_a(0.96), _a(0.86), 'c' + L)
    HUESOS['m' + L] = ((s * 0.105, 0, 0.87), (s * 0.105, 0, 0.44), 'cadera')
    HUESOS['r' + L] = ((s * 0.105, 0, 0.44), (s * 0.105, 0, 0.04), 'm' + L)


# ---------------------------------------------------------------- utilidades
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


def rampa(z, z0, z1):
    # 0 en z0, 1 en z1
    t = (z - z0) / (z1 - z0)
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def difang(a, b):
    d = (a - b + math.pi) % (2 * math.pi) - math.pi
    return d


# ---------------------------------------------------------------- anillos y lofts
# Un corte: dict(z, cx, cy, rx, ry, p=exponente (2 elipse, más = más cuadrado), b=[(ángulo°, alto, ancho°)])
# Ángulos: 0 = +X (afuera del lado R), 90 = +Y (espalda), 270 = -Y (frente). Para el lado L se reflejan.
FRENTE, ESPALDA = 270, 90


def anillo(c, lado=1, eje='z', n=None):
    n = n or N
    p = c.get('p', 2.0)
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        ca, sa = math.cos(a), math.sin(a)
        x = math.copysign(abs(ca) ** (2 / p), ca) * c['rx']
        y = math.copysign(abs(sa) ** (2 / p), sa) * c['ry']
        d = 0.0
        for ang, alto, ancho in c.get('b', ()):
            aa = math.radians(ang if lado > 0 else 180 - ang)
            d += alto * math.exp(-(difang(a, aa) / math.radians(ancho)) ** 2)
        x += ca * d
        y += sa * d
        if eje == 'z':
            pts.append(Vector((c.get('cx', 0) + x, c.get('cy', 0) + y, c['z'])))
        else:  # eje y: el anillo está en el plano XZ (para el chimpún)
            pts.append(Vector((c.get('cx', 0) + x, c['y'], c.get('cz', 0) + y)))
    return pts


def loft(nombre, cortes, mat, lado=1, eje='z', tapa_ini=True, tapa_fin=True, sub=1, piso=None, n=None, bm_fin=None, post=None):
    n = n or N
    bm = bmesh.new()
    anillos = []
    for c in cortes:
        vs = [bm.verts.new(p) for p in anillo(c, lado, eje, n)]
        anillos.append(vs)
    for a, b in zip(anillos, anillos[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for usar, anl in ((tapa_ini, anillos[0]), (tapa_fin, anillos[-1])):
        if usar:
            centro = bm.verts.new(sum((v.co for v in anl), Vector()) / n)
            for i in range(n):
                bm.faces.new((anl[i], anl[(i + 1) % n], centro))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.material_index = IDX[mat]
        f.smooth = True
    if bm_fin:
        bm_fin(bm)
    me = bpy.data.meshes.new(nombre)
    con_slots(me)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    if sub:
        activar(ob)
        m = ob.modifiers.new('Sub', 'SUBSURF')
        m.levels = sub
        bpy.ops.object.modifier_apply(modifier='Sub')
    if post:  # retoque sobre la malla ya subdividida
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        post(bm)
        bm.to_mesh(ob.data)
        bm.free()
    if piso is not None:  # suela plana
        for v in ob.data.vertices:
            v.co.z = max(v.co.z, piso)
    return ob


def aro(nombre, centro, rx, ry, alto, mat, grosor=0.006):
    # banda con grosor (cuello, puños, bastas, banda de la media)
    c0 = dict(z=centro[2] - alto / 2, cx=centro[0], cy=centro[1], rx=rx, ry=ry)
    c1 = dict(z=centro[2] + alto / 2, cx=centro[0], cy=centro[1], rx=rx, ry=ry)
    c2 = dict(z=centro[2] + alto / 2, cx=centro[0], cy=centro[1], rx=rx - grosor, ry=ry - grosor)
    c3 = dict(z=centro[2] - alto / 2, cx=centro[0], cy=centro[1], rx=rx - grosor, ry=ry - grosor)
    return loft(nombre, [c3, c0, c1, c2, c3], mat, tapa_ini=False, tapa_fin=False, sub=0)


# ---------------------------------------------------------------- piezas del cuerpo
def camiseta():
    # camiseta suelta como la de un futbolista: cae recta desde el pecho y tapa el comienzo del short, con pliegues
    pec = [(FRENTE - 30, 0.026, 26), (FRENTE + 30, 0.026, 26)]  # pectorales
    dorsal = [(20, 0.014, 30), (160, 0.014, 30)]  # dorsales
    omo = [(ESPALDA - 35, 0.016, 24), (ESPALDA + 35, 0.016, 24)]  # omóplatos
    pliegue = lambda k: [(a, 0.006 * k * (1 if i % 2 else -0.6), 9) for i, a in enumerate((FRENTE - 50, FRENTE - 20, FRENTE + 15, FRENTE + 45, ESPALDA - 45, ESPALDA - 10, ESPALDA + 30, 10, 170))]
    cortes = [
        dict(z=0.9, cy=0.02, rx=0.212, ry=0.158, p=2.3, b=pliegue(1.6) + [(ESPALDA - 30, 0.03, 40), (ESPALDA + 30, 0.03, 40)]),
        dict(z=0.96, cy=0.016, rx=0.205, ry=0.152, p=2.3, b=pliegue(1.3) + [(ESPALDA - 30, 0.026, 40), (ESPALDA + 30, 0.026, 40)]),
        dict(z=1.04, cy=0.004, rx=0.194, ry=0.14, p=2.4, b=pliegue(1.1)),
        dict(z=1.13, cy=-0.004, rx=0.192, ry=0.14, p=2.5, b=pliegue(0.7)),
        dict(z=1.23, cy=-0.01, rx=0.198, ry=0.145, p=2.6, b=pec + dorsal + pliegue(0.4)),
        dict(z=1.33, cy=-0.012, rx=0.208, ry=0.148, p=2.7, b=pec + dorsal + omo),
        dict(z=1.42, cy=-0.004, rx=0.218, ry=0.136, p=2.8, b=omo + [(FRENTE, 0.01, 50)]),
        dict(z=1.49, rx=0.22, ry=0.116, p=2.8),
        dict(z=1.535, rx=0.176, ry=0.098, p=2.4),
        dict(z=1.565, rx=0.108, ry=0.08, p=2.2),
        dict(z=Z_CUELLO, rx=0.062, ry=0.06),
    ]
    return loft('camiseta', cortes, 'camiseta', tapa_ini=False, tapa_fin=False)


def manga(s):
    # manga holgada hasta medio brazo
    x = s * 0.25
    cortes = [
        dict(z=1.53, cx=s * 0.19, rx=0.02, ry=0.02),
        dict(z=1.52, cx=s * 0.205, rx=0.05, ry=0.05),
        dict(z=1.495, cx=s * 0.232, rx=0.072, ry=0.07, b=[(0, 0.005, 40)]),  # deltoides
        dict(z=1.44, cx=x, rx=0.078, ry=0.075),
        dict(z=1.36, cx=x, rx=0.076, ry=0.074, b=[(FRENTE, 0.004, 12), (ESPALDA, 0.004, 12)]),
        dict(z=1.29, cx=x, rx=0.077, ry=0.075),
        dict(z=1.26, cx=x, rx=0.079, ry=0.077),
    ]
    return loft('manga%+d' % s, cortes, 'manga', lado=s, tapa_fin=False)


def brazo(s):
    x = s * 0.25
    bic = [(FRENTE, 0.014, 35)]
    cortes = [
        dict(z=1.42, cx=x, rx=0.0682, ry=0.0682),
        dict(z=1.34, cx=x, rx=0.0627, ry=0.0649, b=bic + [(ESPALDA, 0.012, 40)]),  # bíceps y tríceps
        dict(z=1.27, cx=x, rx=0.0561, ry=0.0594, b=bic + [(ESPALDA, 0.008, 40)]),
        dict(z=1.22, cx=x, rx=0.0506, ry=0.0528, b=[(ESPALDA, 0.009, 25)]),  # codo
        dict(z=1.16, cx=x, cy=-0.004, rx=0.0572, ry=0.0605, b=[(0, 0.01, 40), (FRENTE + 30, 0.008, 30)]),  # antebrazo
        dict(z=1.09, cx=x, cy=-0.004, rx=0.0484, ry=0.0506, b=[(0, 0.005, 40)]),
        dict(z=1.03, cx=x, rx=0.0374, ry=0.0396),
        dict(z=0.995, cx=x, rx=0.0297, ry=0.0374, p=2.4),  # muñeca
    ]
    return loft('brazo%+d' % s, cortes, 'brazo', lado=s)


def mano(s):
    # palma mirando al cuerpo: delgada en X, ancha en Y; dedos un poco cerrados hacia adentro
    x = s * 0.25
    cortes = [
        dict(z=1.0, cx=x, rx=0.024, ry=0.032),
        dict(z=0.965, cx=x, rx=0.024, ry=0.044, p=2.6),
        dict(z=0.925, cx=x, rx=0.022, ry=0.047, p=2.8),
        dict(z=0.895, cx=x - s * 0.002, rx=0.021, ry=0.045, p=2.8),  # nudillos
        dict(z=0.865, cx=x - s * 0.007, rx=0.018, ry=0.041, p=2.6),
        dict(z=0.84, cx=x - s * 0.013, rx=0.014, ry=0.034, p=2.4),
        dict(z=0.828, cx=x - s * 0.017, rx=0.009, ry=0.022),
    ]
    palma = loft('mano%+d' % s, cortes, 'mano', lado=s)
    pulgar = loft('pulgar%+d' % s, [
        dict(z=0.975, cx=x - s * 0.012, cy=-0.028, rx=0.016, ry=0.017),
        dict(z=0.945, cx=x - s * 0.017, cy=-0.045, rx=0.014, ry=0.014),
        dict(z=0.915, cx=x - s * 0.02, cy=-0.054, rx=0.011, ry=0.011),
        dict(z=0.898, cx=x - s * 0.021, cy=-0.056, rx=0.007, ry=0.007),
    ], 'mano', lado=s)
    return [palma, pulgar]


def cuello():
    return loft('cuello', [
        dict(z=1.53, rx=0.064, ry=0.062),
        dict(z=1.6, rx=0.058, ry=0.059, b=[(FRENTE, 0.005, 20)]),  # nuez
        dict(z=1.66, rx=0.055, ry=0.057),
        dict(z=1.72, rx=0.05, ry=0.053),
    ], 'piel')


def short(s):
    # short holgado hasta medio muslo
    glu = lambda a: [(ESPALDA - 5, a, 48)]  # glúteo detrás de cada cadera
    cortes = [
        dict(z=1.0, cx=s * 0.055, rx=0.09, ry=0.1, p=2.3),
        dict(z=0.94, cx=s * 0.074, cy=0.006, rx=0.104, ry=0.116, p=2.3, b=glu(0.03)),
        dict(z=0.88, cx=s * 0.09, cy=0.012, rx=0.122, ry=0.13, p=2.3, b=glu(0.045)),
        dict(z=0.8, cx=s * 0.1, cy=0.006, rx=0.122, ry=0.126, p=2.2, b=glu(0.012) + [(FRENTE + 25, 0.005, 10), (FRENTE - 15, 0.005, 10)]),
        dict(z=0.7, cx=s * 0.108, rx=0.121, ry=0.121, b=[(FRENTE + 25, 0.006, 10), (ESPALDA + 10, 0.005, 10), (180 - 10, 0.004, 10)]),
        dict(z=0.62, cx=s * 0.112, rx=0.123, ry=0.121),
    ]
    return loft('short%+d' % s, cortes, 'short', lado=s, tapa_ini=False, tapa_fin=False)


def franja_short(s):
    # franja lateral del short (color detalle)
    pts = [(1.0, 0.055, 0.09), (0.94, 0.074, 0.104), (0.88, 0.09, 0.122), (0.8, 0.1, 0.122), (0.7, 0.108, 0.121), (0.625, 0.112, 0.123)]
    return loft('franja_short%+d' % s, [dict(z=z, cx=s * (cx + rx + 0.002), rx=0.004, ry=0.011) for z, cx, rx in pts], 'detalle', lado=s, sub=0)


def pelvis_short():
    # tapa la entrepierna entre las dos piernas del short
    return loft('pelvis', [
        dict(z=1.0, rx=0.145, ry=0.105, p=2.3),
        dict(z=0.93, cy=0.008, rx=0.16, ry=0.118, p=2.3, b=[(ESPALDA, 0.02, 40)]),
        dict(z=0.895, cy=0.008, rx=0.11, ry=0.105),
        dict(z=0.878, rx=0.045, ry=0.055),
    ], 'short', tapa_ini=False)


def pierna(s):
    x = s * 0.105
    cuad = [(FRENTE, 0.014, 45)]
    isq = [(ESPALDA, 0.012, 45)]  # isquiotibiales
    cortes = [
        dict(z=0.76, cx=x, rx=0.0983, ry=0.1030, b=cuad + isq),
        dict(z=0.66, cx=x, rx=0.0866, ry=0.0913, b=cuad + isq + [(180 + 25, 0.006, 30)]),
        dict(z=0.57, cx=x, rx=0.0749, ry=0.0772, b=[(180 - 30, 0.01, 30), (FRENTE, 0.005, 40)]),  # vasto interno
        dict(z=0.5, cx=x, rx=0.0643, ry=0.0679, b=[(FRENTE, 0.01, 30)]),  # rótula
        dict(z=0.455, cx=x, rx=0.0608, ry=0.0643),
    ]
    return loft('pierna%+d' % s, cortes, 'piel', lado=s, tapa_ini=False)


def media(s):
    # media hasta debajo de la rodilla, canillera marcada adelante y gemelos grandes atrás
    x = s * 0.105
    gem = [(ESPALDA - 30, 0.024, 32), (ESPALDA + 35, 0.019, 30), (0, 0.006, 30)]  # gemelos
    can = [(FRENTE, 0.012, 40)]  # canillera
    cortes = [
        dict(z=0.5, cx=x, rx=0.0638, ry=0.0672),
        dict(z=0.43, cx=x, rx=0.0605, ry=0.0650, b=can),
        dict(z=0.36, cx=x, cy=0.008, rx=0.0594, ry=0.0661, b=gem + can),
        dict(z=0.28, cx=x, cy=0.006, rx=0.0538, ry=0.0594, b=gem + can),
        dict(z=0.2, cx=x, rx=0.0437, ry=0.0482, b=can),
        dict(z=0.14, cx=x, rx=0.0370, ry=0.0403, b=[(a, 0.003, 10) for a in (30, 120, 210, 300)]),  # arrugas en el tobillo
        dict(z=0.08, cx=x, rx=0.0347, ry=0.0403),
    ]
    return loft('media%+d' % s, cortes, 'medias', lado=s, post=arrugas_tobillo)


def puno_media(s):
    # puño grueso doblado bajo la rodilla
    x = s * 0.105
    return loft('puno_media%+d' % s, [
        dict(z=0.445, cx=x, rx=0.0627, ry=0.0672),
        dict(z=0.452, cx=x, rx=0.0717, ry=0.0750),
        dict(z=0.5, cx=x, rx=0.0739, ry=0.0773),
        dict(z=0.512, cx=x, rx=0.0672, ry=0.0706),
        dict(z=0.505, cx=x, rx=0.0605, ry=0.0638),
    ], 'medias', lado=s, tapa_ini=False, tapa_fin=False)


def chimpun(s):
    x = s * 0.105
    p = 2.6
    cortes = [
        dict(y=-0.195, cx=x, cz=0.03, rx=0.012, ry=0.01, p=p),
        dict(y=-0.185, cx=x, cz=0.032, rx=0.035, ry=0.024, p=p),
        dict(y=-0.15, cx=x, cz=0.036, rx=0.046, ry=0.032, p=p),
        dict(y=-0.09, cx=x, cz=0.042, rx=0.05, ry=0.04, p=p),
        dict(y=-0.03, cx=x, cz=0.055, rx=0.048, ry=0.055, p=p),
        dict(y=0.02, cx=x, cz=0.068, rx=0.044, ry=0.068, p=p),
        dict(y=0.055, cx=x, cz=0.07, rx=0.04, ry=0.066, p=p),
        dict(y=0.075, cx=x, cz=0.06, rx=0.032, ry=0.05, p=p),
        dict(y=0.085, cx=x, cz=0.05, rx=0.012, ry=0.02, p=p),
    ]
    botin = loft('botin%+d' % s, cortes, 'botin', lado=s, eje='y', piso=0.016)
    suela = loft('suela%+d' % s, [dict(y=c['y'] + (0.004 if c['y'] > 0 else -0.004), cx=x, cz=0.012, rx=c['rx'] + 0.004, ry=0.012, p=3)
                                  for c in cortes], 'suela', lado=s, eje='y', piso=0.0)
    for v in suela.data.vertices:
        v.co.z = min(v.co.z, 0.02)
    # franja lateral (afuera)
    franja = loft('franja%+d' % s, [dict(y=y, cx=x + s * (0.047 if y < 0.02 else 0.043), cz=0.045 + (y + 0.08) * 0.25, rx=0.004, ry=0.008)
                                    for y in (-0.08, -0.05, -0.02, 0.01, 0.035)], 'acento', lado=s, eje='y', sub=0)
    bm = bmesh.new()
    for sy, sx in ((-0.15, -0.025), (-0.15, 0.025), (-0.09, -0.03), (-0.09, 0.03), (-0.03, -0.025), (-0.03, 0.025), (0.05, -0.02), (0.05, 0.02)):
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.006, radius2=0.009, depth=0.014)
        for v in r['verts']:
            v.co += Vector((x + sx, sy, -0.006))
    for f in bm.faces:
        f.material_index = IDX['suela']
    me = bpy.data.meshes.new('estoperoles%+d' % s)
    con_slots(me)
    bm.to_mesh(me)
    bm.free()
    est = bpy.data.objects.new('estoperoles%+d' % s, me)
    bpy.context.collection.objects.link(est)
    return [botin, suela, franja, est]


# ---------------------------------------------------------------- ropa con pliegues (v3)
from mathutils import noise as ruido


def gauss3(p, c, r):
    return math.exp(-((p - Vector(c)).length / r) ** 2)


def skin_obj(nombre, verts, edges, sub=2):
    me = bpy.data.meshes.new(nombre)
    me.from_pydata([p for p, _ in verts], edges, [])
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    ob.modifiers.new('Skin', 'SKIN')
    for i, (_, r) in enumerate(verts):
        me.skin_vertices[0].data[i].radius = r
    me.skin_vertices[0].data[0].use_root = True
    ob.modifiers.new('Sub', 'SUBSURF').levels = sub
    activar(ob)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    con_slots(me)
    return ob


def suavizar_zona(bm, centro, radio, iters=20, fuerza=0.6):
    # alisa una zona (relleno el hueco entre trapecio y hombro, sin "bola" en la unión)
    zona = [(v, fuerza * s01(1 - (v.co - Vector(centro)).length / radio)) for v in bm.verts]
    zona = [(v, w) for v, w in zona if w > 0]
    for _ in range(iters):
        nuevos = []
        for v, w in zona:
            vec = [e.other_vert(v).co for e in v.link_edges]
            if vec:
                prom = sum(vec, Vector()) / len(vec)
                nuevos.append((v, v.co.lerp(prom, w)))
        for v, co in nuevos:
            v.co = co


def en_manga(p):
    # t: avance a lo largo del brazo desde el hombro; perp: distancia al eje del brazo
    s = 1 if p.x >= 0 else -1
    r = p - hombro(s)
    d = dir_brazo(s)
    t = r.dot(d)
    perp = (r - d * t).length
    return s, t, perp


def es_manga(p):
    s, t, perp = en_manga(p)
    return t > 0.035 and perp < 0.115


def camiseta_v3():
    # Una sola pieza (torso + mangas, brazos en A): el hombro cae continuo desde el cuello.
    V = [((0, 0.02, 0.74), (0.236, 0.182)), ((0, 0.02, 0.84), (0.236, 0.182)), ((0, 0.014, 0.97), (0.224, 0.168)), ((0, 0.004, 1.06), (0.21, 0.155)),
         ((0, -0.006, 1.16), (0.208, 0.155)), ((0, -0.01, 1.27), (0.215, 0.16)), ((0, -0.006, 1.37), (0.222, 0.158)),
         ((0, 0, 1.44), (0.212, 0.142)), ((0, 0, 1.52), (0.13, 0.097)), ((0, 0, 1.62), (0.074, 0.071))]
    # torso y mangas como tubos sueltos; un remallado por vóxeles los funde en una sola tela sin costuras
    partes = [skin_obj('camiseta', V, [(i, i + 1) for i in range(9)], sub=2)]
    for s in (-1, 1):
        j, d = hombro(s), dir_brazo(s)
        Vm = [((s * 0.12, 0, 1.44), (0.08, 0.078)), (tuple(j + Vector((-s * 0.018, 0, -0.042))), (0.084, 0.08)),
              (tuple(j + d * 0.1), (0.088, 0.086)), (tuple(j + d * 0.19), (0.086, 0.085)), (tuple(j + d * 0.27), (0.088, 0.087)),
              (tuple(j + d * 0.36), (0.088, 0.087))]
        partes.append(skin_obj('manga_tmp', Vm, [(i, i + 1) for i in range(5)], sub=2))
    ob = partes[0]
    activar(ob)
    for o in partes[1:]:
        o.select_set(True)
    bpy.ops.object.join()
    rm = ob.modifiers.new('Fundir', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = 0.0155
    bpy.ops.object.modifier_apply(modifier=rm.name)
    con_slots(ob.data)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for s in (-1, 1):
        suavizar_zona(bm, (s * 0.22, 0, 1.47), 0.12, iters=25, fuerza=0.6)
    # cortes: basta, cuello y bocamangas
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, Z_CAMISETA), plane_no=(0, 0, -1), clear_outer=True)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, Z_CUELLO), plane_no=(0, 0, 1), clear_outer=True)
    for s in (-1, 1):
        def en_brazo(e, s=s):
            c = e.co if isinstance(e, bmesh.types.BMVert) else sum((v.co for v in e.verts), Vector()) / len(e.verts)
            ss, t, perp = en_manga(c)
            return ss == s and t > 0.12 and perp < 0.12 and c.x * s > 0.24
        lado = [e for e in bm.verts[:] + bm.edges[:] + bm.faces[:] if en_brazo(e)]
        bmesh.ops.bisect_plane(bm, geom=lado, plane_co=hombro(s) + dir_brazo(s) * 0.245, plane_no=dir_brazo(s), clear_outer=True)
        lado = [e for e in bm.verts[:] + bm.edges[:] + bm.faces[:] if en_brazo(e)]
        bmesh.ops.bisect_plane(bm, geom=lado, plane_co=hombro(s) + dir_brazo(s) * 0.222, plane_no=dir_brazo(s))
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        f.material_index = IDX['manga' if es_manga(c) or (abs(c.x) > 0.17 and c.z > 1.36) else 'camiseta']
        if es_manga(c) and en_manga(c)[1] > 0.222:
            f.material_index = IDX['detalle']  # bocamanga
        f.smooth = True
    # volumen del cuerpo y pliegues de la tela (a lo largo de la normal)
    desp = {}
    for v in bm.verts:
        p, n = v.co, v.normal
        d = 0.0
        frente, espalda = max(0, -n.y), max(0, n.y)
        for sx in (-1, 1):
            d += 0.02 * gauss3(p, (sx * 0.085, -0.15, 1.3), 0.085) * frente  # pectorales
            d += 0.014 * gauss3(p, (sx * 0.1, 0.14, 1.37), 0.08) * espalda  # omóplatos
            d += 0.01 * gauss3(p, (sx * 0.18, 0.02, 1.22), 0.08) * max(0, n.x * sx)  # dorsales
        s, t, perp = en_manga(p)
        manga = t > 0.035 and perp < 0.115
        if not manga:
            a = math.atan2(p.x, -p.y)
            w = ruido.noise(p * 5.0)
            # tela que cae en la basta (ondas verticales) y arrugas en la cintura
            d += 0.009 * math.sin(a * 9 + 2.5 * w) * s01((1.04 - p.z) / 0.14)
            d += 0.006 * math.sin(2 * math.pi * (p.z + 0.03 * ruido.noise(p * 4.0 + Vector((3, 1, 2)))) / 0.085 + 3 * p.x) \
                * banda(p.z, 0.96, 1.2, 0.05) * (0.5 + 0.5 * abs(math.sin(a)))
            # pliegues diagonales que salen de la axila hacia el pecho y la espalda
            c = Vector((s * 0.2, 0, 1.37))
            vx, vz = (p.x - c.x) * s, p.z - c.z
            r = math.hypot(vx, vz)
            b = math.atan2(vz, -vx)
            d += 0.006 * math.sin(b * 7 + 1.5 * ruido.noise(p * 6.0)) * s01((r - 0.03) / 0.04) * s01((0.2 - r) / 0.07)
        else:
            # mangas: arrugas alrededor y la bocamanga un poco abierta
            dd = dir_brazo(s)
            q = (p - hombro(s)) - dd * t
            psi = math.atan2(q.y, q.x * s * math.cos(APOSE) + q.z * math.sin(APOSE))
            d += 0.005 * math.sin(psi * 5 + t * 28 + 1.5 * ruido.noise(p * 6.0)) * s01((t - 0.05) / 0.05)
            d += 0.005 * s01((t - 0.18) / 0.06)
        d += 0.0016 * ruido.noise(p * 30.0)
        dv = n * d
        if manga:
            dd = dir_brazo(s)
            dv -= dd * dv.dot(dd) * s01((t - 0.2) / 0.03)
        else:
            dv.z *= s01((p.z - Z_CAMISETA) / 0.03)
        desp[v] = dv
    for v, dv in desp.items():
        v.co += dv
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def pesos_camiseta(ob):
    for n in HUESOS:
        if n not in ob.vertex_groups:
            ob.vertex_groups.new(name=n)
    for v in ob.data.vertices:
        s, t, perp = en_manga(v.co)
        L = 'L' if s < 0 else 'R'
        brazo = s01((t - 0.01) / 0.15) * s01((0.14 - perp) / 0.05)
        k = rampa(v.co.z, 0.98, 1.1)
        resto = 1 - brazo
        for n, w in (('h' + L, brazo), ('torso', resto * k), ('cadera', resto * (1 - k))):
            if w > 0.001:
                ob.vertex_groups[n].add([v.index], w, 'REPLACE')


def short_v3():
    V = [((0, 0, 1.12), (0.17, 0.125)), ((0, 0, 1.02), (0.17, 0.125)), ((0, 0.008, 0.94), (0.195, 0.15)), ((0, 0.01, 0.875), (0.17, 0.14))]
    E = [(0, 1), (1, 2), (2, 3)]
    for s in (-1, 1):
        b = len(V)
        V += [((s * 0.1, 0.01, 0.82), (0.148, 0.15)), ((s * 0.108, 0.004, 0.72), (0.134, 0.134)), ((s * 0.112, 0, 0.6), (0.138, 0.136)), ((s * 0.114, 0, 0.48), (0.138, 0.136))]
        E += [(3, b), (b, b + 1), (b + 1, b + 2), (b + 2, b + 3)]
    ob = skin_obj('short', V, E, sub=2)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.97), plane_no=(0, 0, 1), clear_outer=True)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.62), plane_no=(0, 0, -1), clear_outer=True)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.645), plane_no=(0, 0, 1))
    for yc in (0.008 - 0.015, 0.008 + 0.015):  # bordes rectos de la franja lateral
        afuera = [e for e in bm.verts[:] + bm.edges[:] + bm.faces[:] if abs((e.co if isinstance(e, bmesh.types.BMVert) else
                  sum((v.co for v in e.verts), Vector()) / len(e.verts)).x) > 0.1]
        bmesh.ops.bisect_plane(bm, geom=afuera, plane_co=(0, yc, 0), plane_no=(0, 1, 0))
    bm.normal_update()
    desp = {}
    for v in bm.verts:
        p, n = v.co, v.normal
        d = 0.0
        sx = 1 if p.x >= 0 else -1
        d += 0.035 * gauss3(p, (sx * 0.085, 0.12, 0.84), 0.08) * max(0, n.y) * s01((0.93 - p.z) / 0.05)  # glúteos
        # pliegues que salen de la entrepierna (adelante y atrás)
        for cy, fac in ((-0.1, max(0, -n.y)), (0.11, max(0, n.y))):
            vx, vz = p.x, p.z - 0.83
            r = math.hypot(vx, vz)
            b = math.atan2(vz, vx)
            d += 0.009 * math.sin(b * 8 + 1.5 * ruido.noise(p * 6.0)) * s01((r - 0.03) / 0.03) * s01((0.22 - r) / 0.06) * fac
        # caída de la tela en la basta
        a = math.atan2(p.x - sx * 0.11, -p.y)
        d += 0.011 * math.sin(a * 9 + 2 * ruido.noise(p * 5.0)) * s01((0.74 - p.z) / 0.09)
        d += 0.0016 * ruido.noise(p * 30.0)
        dv = n * d
        dv.z *= s01((p.z - 0.63) / 0.03)
        k = 0.13 * s01((p.z - 0.87) / 0.05)
        dv += Vector((-p.x * k, -(p.y - 0.008) * k, 0))
        desp[v] = dv
    for v, dv in desp.items():
        v.co += dv
    for f in bm.faces:
        c = f.calc_center_median()
        sx = 1 if c.x >= 0 else -1
        franja = abs(c.y - 0.008) < 0.015 and abs(c.x) > 0.13 and c.z < 0.95
        f.material_index = IDX['detalle' if franja or c.z < 0.644 else 'short']
        f.smooth = True
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def medida_boca(ob, s, t0):
    # radio de la bocamanga (en coordenadas del brazo recto) para el puño
    pts = []
    for v in ob.data.vertices:
        ss, t, perp = en_manga(v.co)
        if ss == s and abs(t - t0) < 0.006 and perp < 0.13:
            pts.append(perp)
    return (sum(pts) / len(pts)) if pts else 0.08


def franja_v3(sh, s):
    # franja lateral del short, pegada a su costado de afuera
    cortes = []
    for z in (0.955, 0.9, 0.84, 0.77, 0.7, 0.635):
        xs = [v.co.x * s for v in sh.data.vertices if abs(v.co.z - z) < 0.025 and v.co.x * s > 0 and abs(v.co.y) < 0.05]
        cortes.append(dict(z=z, cx=s * (max(xs) + 0.001), rx=0.004, ry=0.011))
    return loft('franja_short%+d' % s, cortes, 'detalle', lado=s, sub=0)


def medida(obs, z, lado=0, margen=0.006):
    pts = [v.co for ob in obs for v in ob.data.vertices if abs(v.co.z - z) < margen and (lado == 0 or v.co.x * lado > 0.02)]
    xs = [p.x for p in pts]; ys = [p.y for p in pts]
    return Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, z)), (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


def arrugas_tobillo(bm):
    bm.normal_update()
    for v in bm.verts:
        z = v.co.z
        v.co += v.normal * (0.003 * math.sin(2 * math.pi * z / 0.018 + 2 * ruido.noise(v.co * 8.0)) * banda(z, 0.1, 0.21, 0.03))


# ---------------------------------------------------------------- cabeza
def cabeza():
    # Cabeza por cortes (unidad ~1 = radio). La UV es esférica desde el centro, igual que SphereGeometry de Three
    # (frente en u = 0.25), así la cara pintada y la foto del creador caen en su sitio.
    F = FRENTE
    par = lambda d, alto, ancho: [(F - d, alto, ancho), (F + d, alto, ancho)]
    cortes = [
        dict(z=1.0, rx=0.05, ry=0.06, cy=0.04),
        dict(z=0.96, rx=0.34, ry=0.4, cy=0.04),
        dict(z=0.84, rx=0.62, ry=0.72, cy=0.04),
        dict(z=0.64, rx=0.84, ry=0.92, cy=0.04),
        dict(z=0.44, rx=0.93, ry=0.99, cy=0.03),
        dict(z=0.3, rx=0.95, ry=1.0, cy=0.02),
        dict(z=0.15, rx=0.95, ry=0.99, cy=0.02),
        dict(z=0.0, rx=0.94, ry=0.97, cy=0.02),
        dict(z=-0.15, rx=0.9, ry=0.94, cy=0.01),
        dict(z=-0.3, rx=0.85, ry=0.91, cy=0.0, b=[(ESPALDA, -0.08, 70)]),
        dict(z=-0.42, rx=0.83, ry=0.88, cy=-0.01, b=[(ESPALDA, -0.24, 70)], p=2.3),
        dict(z=-0.52, rx=0.8, ry=0.84, cy=-0.03, b=[(ESPALDA, -0.34, 70)], p=2.6),  # ángulo de la mandíbula
        dict(z=-0.62, rx=0.68, ry=0.76, cy=-0.08, b=[(F, 0.03, 26), (ESPALDA, -0.32, 70)], p=2.6),  # mentón
        dict(z=-0.71, rx=0.5, ry=0.6, cy=-0.14, b=[(F, 0.03, 26)], p=2.4),
        dict(z=-0.77, rx=0.3, ry=0.38, cy=-0.2),
        dict(z=-0.8, rx=0.08, ry=0.1, cy=-0.22),
    ]

    def rasgos(bm):
        uv = bm.loops.layers.uv.new('UVMap')
        for f in bm.faces:
            q = []
            for l in f.loops:
                d = l.vert.co.normalized()
                th = math.acos(max(-1, min(1, d.z)))
                ph = math.atan2(-d.y, -d.x) % (2 * math.pi)
                q.append([ph / (2 * math.pi), 1 - th / math.pi])
            if max(a for a, _ in q) - min(a for a, _ in q) > 0.5:
                for a in q:
                    if a[0] < 0.5: a[0] += 1
            for l, a in zip(f.loops, q):
                l[uv].uv = a
            f.material_index = IDX['cara']
        # rasgos: relieves suaves y localizados hacia adelante (-y)
        g = lambda v, c, w: math.exp(-((v - c) / w) ** 2)
        for v in bm.verts:
            x, z = v.co.x, v.co.z
            fr = max(0.0, -v.co.y / max(0.3, v.co.length))
            d = 0.0
            d += 0.05 * g(x, 0, 0.5) * g(z, 0.37, 0.07)  # arco de las cejas
            d -= 0.04 * (g(x, -0.3, 0.13) + g(x, 0.3, 0.13)) * g(z, 0.2, 0.08)  # cuencas de los ojos
            d += 0.05 * g(x, 0, 0.07) * g(z, 0.16, 0.12)  # puente de la nariz
            d += 0.16 * g(x, 0, 0.085) * g(z, -0.07, 0.1)  # nariz
            d += 0.04 * (g(x, -0.1, 0.05) + g(x, 0.1, 0.05)) * g(z, -0.12, 0.05)  # aletas
            d += 0.035 * (g(x, -0.5, 0.16) + g(x, 0.5, 0.16)) * g(z, 0.0, 0.12)  # pómulos
            d += 0.04 * g(x, 0, 0.17) * g(z, -0.28, 0.05)  # labio de arriba
            d += 0.035 * g(x, 0, 0.15) * g(z, -0.39, 0.04)  # labio de abajo
            d -= 0.02 * g(x, 0, 0.12) * g(z, -0.47, 0.04)  # hoyo sobre el mentón
            d += 0.06 * g(x, 0, 0.2) * g(z, -0.58, 0.08)  # mentón
            v.co.y -= d * fr

    ob = loft('Cabeza', cortes, 'cara', n=48, sub=2, post=rasgos)
    # menos caras, misma forma
    activar(ob)
    dec = ob.modifiers.new('Menos', 'DECIMATE')
    dec.ratio = 0.3
    bpy.ops.object.modifier_apply(modifier='Menos')
    for p in ob.data.polygons:
        p.use_smooth = True
    # orejas (planas con borde), color piel liso
    for sx in (-1, 1):
        o = loft('oreja%+d' % sx, [
            dict(z=0.24, cx=sx * 0.9, cy=0.12, rx=0.05, ry=0.1),
            dict(z=0.16, cx=sx * 0.93, cy=0.1, rx=0.08, ry=0.17),
            dict(z=0.0, cx=sx * 0.94, cy=0.08, rx=0.08, ry=0.17),
            dict(z=-0.14, cx=sx * 0.92, cy=0.05, rx=0.07, ry=0.12),
            dict(z=-0.2, cx=sx * 0.9, cy=0.03, rx=0.04, ry=0.06),
        ], 'piel', lado=sx, n=12)
        activar(ob)
        o.select_set(True)
        bpy.ops.object.join()
    ob.name = 'Cabeza'
    ob.data.name = 'cabeza'
    # en Blender se ve en su sitio (cara ovalada); en Three se reubica y se escala según el rostro
    ob.location = (0, 0, 1.77)
    ob.scale = (0.106, 0.117, 0.128)
    return ob


# ---------------------------------------------------------------- cabello y barba
# Todo en las unidades de la cabeza (radio ~1). Cada estilo es un objeto suelto "pelo_<estilo>" / "barba_<tipo>"
# que en Three se cuelga de la cabeza. El casquete se arma sobre la superficie real de la cabeza (rayos desde el centro).
from mathutils.bvhtree import BVHTree


def bvh_cabeza(cab):
    bm = bmesh.new()
    bm.from_mesh(cab.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != IDX['cara']], context='FACES')
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t


def dir_de(th, ph):
    # th desde arriba; ph = 0 al frente (-Y), positivo hacia +X
    return Vector((math.sin(th) * math.sin(ph), -math.sin(th) * math.cos(ph), math.cos(th)))


def interp(tabla, x):
    if x <= tabla[0][0]: return tabla[0][1]
    for (x0, y0), (x1, y1) in zip(tabla, tabla[1:]):
        if x <= x1: return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return tabla[-1][1]


def s01(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def banda(v, lo, hi, w=0.04):
    return s01((v - lo) / w) * s01((hi - v) / w)


# línea del cabello (en fracciones de π desde arriba) según el ángulo |ph|: frente, sienes, patillas, sobre la oreja, nuca
LINEA = [(0, 0.25), (40, 0.28), (60, 0.37), (70, 0.5), (80, 0.52), (88, 0.41), (100, 0.43), (120, 0.6), (180, 0.69)]
linea_normal = lambda ph: math.pi * interp(LINEA, abs(math.degrees(ph)))
mech = lambda th, ph, k=1: k * (0.014 * math.sin(ph * 22 + th * 9) + 0.01 * math.sin(ph * 13 - th * 14))


def objeto_cabeza(nombre, bm):
    for f in bm.faces:
        if f.normal.dot(f.calc_center_median()) < 0:
            f.normal_flip()
        f.smooth = True
    me = bpy.data.meshes.new(nombre)
    con_slots(me)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    ob.location = (0, 0, 1.77)
    ob.scale = (0.106, 0.117, 0.128)
    return ob


def casquete(nombre, bvh, grosor, cobertura=None, linea=linea_normal, borde=0.06, seg=64, anillos=44, mat='pelo', th0=0.0, ph_lim=math.pi):
    """Capa sobre la cabeza. grosor(th, ph, sup) en unidades; cobertura(th, ph, sup) en 0..1 (si no, la línea del cabello).
    En el borde la capa se hunde bajo la piel: el corte con la cabeza da una línea suave, sin escalones."""
    cerrado = ph_lim >= math.pi
    bm = bmesh.new()
    filas = []
    for i in range(anillos + 1):
        th = th0 + (math.pi * 0.93 - th0) * i / anillos
        fila = []
        for j in range(seg if cerrado else seg + 1):
            ph = -ph_lim + 2 * ph_lim * j / seg
            d = dir_de(th, ph)
            hit = bvh.ray_cast(Vector((0, 0, 0)), d)
            sup = hit[0] if hit[0] is not None else d
            c = cobertura(th, ph, sup) if cobertura else s01((linea(ph) - th) / (borde * math.pi))
            t = grosor(th, ph, sup) * c if c > 0 else 0.0
            fila.append((bm.verts.new(sup + d * (-0.02 + (0.03 + max(0.0, t)) * c)), c))
        filas.append(fila)
    for a, b in zip(filas, filas[1:]):
        for j in range(seg):
            k = (j + 1) % len(a)
            if max(a[j][1], a[k][1], b[j][1], b[k][1]) > 0.002:
                bm.faces.new((a[j][0], a[k][0], b[k][0], b[j][0]))
    if th0 == 0:
        bmesh.ops.remove_doubles(bm, verts=[v for v, _ in filas[0]], dist=1e-5)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges[:])
    for f in bm.faces:
        f.material_index = IDX[mat]
    return objeto_cabeza(nombre, bm)


def mechon(nombre, cortes, n=24, ondas=0.025):
    # loft de pelo (cola, trenzas, pelo largo), con ondas a lo largo
    for c in cortes:
        c.setdefault('b', [(a, ondas, 7) for a in range(0, 360, 24)])
    ob = loft(nombre, cortes, 'pelo', n=n)
    ob.location = (0, 0, 1.77)
    ob.scale = (0.106, 0.117, 0.128)
    return ob


def unir(nombre, partes):
    activar(partes[0])
    for p in partes[1:]:
        p.select_set(True)
    bpy.ops.object.join()
    partes[0].name = nombre
    partes[0].data.name = nombre
    return partes[0]


def melena(nombre, extra=0.0, largo=1.9):
    cortes = [
        dict(z=0.55, cy=0.1, rx=0.95, ry=0.95),
        dict(z=0.2, cy=0.12, rx=1.03 + extra, ry=1.0 + extra * 0.5),
        dict(z=-0.2, cy=0.26, rx=0.99 + extra, ry=0.84),
        dict(z=-0.6, cy=0.42, rx=0.92 + extra, ry=0.62),
        dict(z=-1.0, cy=0.56, rx=0.92 + extra, ry=0.45),
        dict(z=-1.45, cy=0.74, rx=0.92 + extra, ry=0.3),
        dict(z=-largo, cy=0.84, rx=0.86 + extra, ry=0.2),
    ]
    return mechon(nombre, cortes, n=40, ondas=0.03)


def cabellos(cab):
    bvh = bvh_cabeza(cab)
    top = lambda th: max(0.0, math.cos(th))
    g = lambda v, c, w: math.exp(-((v - c) / w) ** 2)
    obs = []
    arriba = lambda th, lim=0.36: s01((lim * math.pi - th) / (0.1 * math.pi))  # 1 en la parte de arriba, 0 en los costados
    # corto moderno: costados rapados (degradado) y volumen texturizado arriba
    obs.append(casquete('pelo_corto', bvh, lambda th, ph, p: 0.018 + arriba(th) * (0.11 + 0.03 * top(th) + mech(th, ph, 1.6)), seg=72, anillos=52))
    obs.append(casquete('pelo_rapado', bvh, lambda th, ph, p: 0.016, borde=0.03))
    # peinado: jopo hacia arriba y adelante, costados cortos, raya a un lado
    obs.append(casquete('pelo_peinado', bvh, lambda th, ph, p: 0.02 + arriba(th, 0.38) * (0.12 + 0.12 * g(th, 0.2 * math.pi, 0.12 * math.pi) * g(ph, 0.1, 0.7)
                        + 0.04 * max(0, math.sin(ph)) + mech(th, ph, 1.4)) - 0.04 * g(ph, -0.65, 0.05) * arriba(th, 0.38), seg=72, anillos=52))
    obs.append(casquete('pelo_flequillo', bvh, lambda th, ph, p: 0.08 + 0.04 * top(th) + mech(th, ph),
                        linea=lambda ph: linea_normal(ph) + 0.12 * math.pi * math.exp(-(ph / 0.7) ** 2)))
    obs.append(casquete('pelo_rulos', bvh, lambda th, ph, p: 0.13 + 0.05 * top(th) + 0.11 * abs(math.sin(ph * 10) * math.sin(th * 12)), seg=80, anillos=56))
    obs.append(casquete('pelo_afro', bvh, lambda th, ph, p: 0.34 + 0.12 * top(th) + 0.04 * abs(math.sin(ph * 14) * math.sin(th * 16)),
                        borde=0.1, seg=72, anillos=48))
    obs.append(unir('pelo_largo', [casquete('pl_cas', bvh, lambda th, ph, p: 0.09 + 0.04 * top(th) + mech(th, ph)), melena('pl_mel')]))
    obs.append(unir('pelo_hippie', [casquete('ph_cas', bvh, lambda th, ph, p: 0.12 + 0.05 * top(th) + mech(th, ph, 1.3)),
                                    melena('ph_mel', extra=0.1, largo=2.3)]))
    cola = mechon('pc_cola', [
        dict(z=0.15, cy=0.9, rx=0.12, ry=0.12), dict(z=0.05, cy=1.05, rx=0.17, ry=0.16), dict(z=-0.2, cy=1.18, rx=0.18, ry=0.16),
        dict(z=-0.55, cy=1.22, rx=0.15, ry=0.14), dict(z=-0.9, cy=1.18, rx=0.11, ry=0.1), dict(z=-1.2, cy=1.12, rx=0.06, ry=0.06),
        dict(z=-1.35, cy=1.1, rx=0.02, ry=0.02)])
    obs.append(unir('pelo_cola', [casquete('pc_cas', bvh, lambda th, ph, p: 0.035 + mech(th, ph, 0.3)), cola]))
    mono = mechon('pm_mono', [dict(z=z, cy=0.42, rx=r, ry=r) for z, r in
                              ((1.12, 0.05), (1.08, 0.18), (1.0, 0.27), (0.9, 0.3), (0.8, 0.27), (0.72, 0.15))], ondas=0.02)
    obs.append(unir('pelo_mono', [casquete('pm_cas', bvh, lambda th, ph, p: 0.04 + mech(th, ph, 0.3)), mono]))
    # mohicano: cresta al centro con puntas + costados rapados
    cresta = casquete('pk_cresta', bvh, lambda th, ph, p: 0.3 + 0.18 * max(0, math.sin(th * 20)),
                      cobertura=lambda th, ph, p: s01((linea_normal(ph) - th) / (0.04 * math.pi)) * s01((0.2 - abs(p.x)) / 0.07))
    obs.append(unir('pelo_mohicano', [casquete('pk_base', bvh, lambda th, ph, p: 0.012, borde=0.03), cresta]))
    # trenzas pegadas (surcos) y cinco trenzas que caen atrás
    trenzas = [casquete('pt_cas', bvh, lambda th, ph, p: 0.04 + 0.025 * abs(math.sin(ph * 10)))]
    for i, x in enumerate((-0.42, -0.21, 0.0, 0.21, 0.42)):
        cortes = []
        for k in range(18):
            z = -0.15 - k * 0.075
            r = (0.095 if k % 2 == 0 else 0.065) * (1 - k / 30)
            cortes.append(dict(z=z, cx=x * (1 - k / 40), cy=0.88 + k * 0.012 - abs(x) * 0.25, rx=r, ry=r))
        trenzas.append(mechon('pt_%d' % i, cortes, n=10, ondas=0.0))
    obs.append(unir('pelo_trenzas', trenzas))
    return obs


def barbas(cab):
    bvh = bvh_cabeza(cab)
    g = lambda v, c, w: math.exp(-((v - c) / w) ** 2)
    frente = lambda p: s01((-p.y - 0.25) / 0.15)
    boca = lambda p: banda(abs(p.x), -1, 0.21, 0.04) * banda(p.z, -0.44, -0.27, 0.03)  # hueco de los labios
    bigote = lambda p: banda(abs(p.x), -1, 0.26, 0.04) * banda(p.z, -0.31, -0.17, 0.03) * frente(p)
    obs = []
    obs.append(casquete('barba_completa', bvh, lambda th, ph, p: 0.06 + 0.05 * g(p.z, -0.7, 0.15) + mech(th, ph, 0.4),
                        cobertura=lambda th, ph, p: max(bigote(p), s01((0.4 - p.y) / 0.15) * banda(p.z, -1.2, -0.05 + 0.2 * s01((abs(p.x) - 0.6) / 0.2), 0.06)
                                                       * (1 - boca(p)) * (1 - banda(p.z, -0.29, -0.05, 0.03) * banda(abs(p.x), -1, 0.3, 0.05))),
                        seg=72, anillos=48, th0=0.45 * math.pi, ph_lim=0.75 * math.pi))
    obs.append(casquete('barba_candado', bvh, lambda th, ph, p: 0.04 + mech(th, ph, 0.3),
                        cobertura=lambda th, ph, p: max(bigote(p),
                                                        banda(abs(p.x), -1, 0.22, 0.04) * banda(p.z, -0.88, -0.44, 0.04) * frente(p),
                                                        banda(abs(p.x), 0.15, 0.28, 0.03) * banda(p.z, -0.5, -0.22, 0.03) * frente(p)),
                        seg=72, anillos=48, th0=0.45 * math.pi, ph_lim=0.75 * math.pi))
    obs.append(casquete('barba_chivo', bvh, lambda th, ph, p: 0.05 + 0.07 * s01((-0.62 - p.z) / 0.2),
                        cobertura=lambda th, ph, p: banda(abs(p.x), -1, 0.13, 0.04) * banda(p.z, -0.9, -0.5, 0.04) * frente(p),
                        seg=72, anillos=48, th0=0.45 * math.pi, ph_lim=0.75 * math.pi))
    obs.append(casquete('barba_bigote', bvh, lambda th, ph, p: 0.045, cobertura=lambda th, ph, p: bigote(p), seg=72, anillos=48, th0=0.45 * math.pi, ph_lim=0.75 * math.pi))
    return obs


# ---------------------------------------------------------------- pesos
def pesos_vertice(co, pieza):
    x, z = co.x, co.z
    L = 'L' if x < 0 else 'R'
    if pieza == 'brazo':
        k = rampa(z, 1.28, 1.17)  # codo
        m = rampa(z, 1.0, 0.95)  # muñeca
        return {'h' + L: 1 - k, 'c' + L: k * (1 - m), 'mano' + L: k * m}
    if pieza == 'manga':
        t = rampa(z, 1.5, 1.58) * 0.5  # la parte de arriba acompaña un poco al torso
        return {'torso': t, 'h' + L: 1 - t}
    if pieza == 'pie':
        return {'r' + L: 1}
    if pieza == 'cuello':
        k = rampa(z, 1.62, 1.72)
        return {'torso': 1 - k, 'cabeza': k}
    if pieza == 'camiseta':
        k = rampa(z, 0.98, 1.1)
        return {'cadera': 1 - k, 'torso': k}
    if pieza == 'short':
        k = rampa(z, 0.95, 0.74)
        return {'cadera': 1 - k, 'm' + L: k}
    # pierna y media
    k = rampa(z, 0.9, 0.78)
    r = rampa(z, 0.5, 0.4)
    return {'cadera': (1 - k) * (1 - r), 'm' + L: k * (1 - r), 'r' + L: r}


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
    for n, (a, b, _) in HUESOS.items():
        h = arm.edit_bones.new(n)
        h.head, h.tail, h.roll = a, b, 0
    for n, (_, _, padre) in HUESOS.items():
        if padre:
            arm.edit_bones[n].parent = arm.edit_bones[padre]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def uv_camiseta(ob):
    # proyección cilíndrica: frente u=0.5, costados 0.25/0.75, espalda en el borde; v=1 en el cuello
    me = ob.data
    uv = me.uv_layers[0] if me.uv_layers else me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        q = []
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if p.material_index == IDX['camiseta']:
                q.append([0.5 + math.atan2(co.x, -co.y) / (2 * math.pi), (co.z - Z_CAMISETA) / (Z_CUELLO - Z_CAMISETA)])
            else:
                q.append([0.5, 0.5])
        if p.material_index == IDX['camiseta'] and max(a for a, _ in q) - min(a for a, _ in q) > 0.5:
            for a in q:
                if a[0] < 0.5: a[0] += 1
        for li, a in zip(p.loop_indices, q):
            uv.data[li].uv = a


# ---------------------------------------------------------------- armado
def construir(exportar=True):
    limpiar()
    materiales()
    piezas = []  # (objeto, tipo de pesos, lado si va en postura en A)
    cam = camiseta_v3()
    pesos_camiseta(cam)
    piezas.append((cam, None, 0))
    piezas.append((cuello(), 'cuello', 0))
    piezas.append((aro('cuello_aro', (0, 0, Z_CUELLO - 0.004), 0.072, 0.07, 0.02, 'detalle'), 'camiseta', 0))
    sh = short_v3()
    piezas.append((sh, 'short', 0))
    for s in (-1, 1):
        piezas.append((brazo(s), 'brazo', s))
        for m in mano(s):
            piezas.append((m, 'brazo', s))
        piezas.append((pierna(s), 'pierna', 0))
        piezas.append((media(s), 'pierna', 0))
        piezas.append((puno_media(s), 'pierna', 0))
        piezas.append((aro('banda%+d' % s, (s * 0.105, 0, 0.472), 0.075, 0.078, 0.014, 'detalle'), 'pierna', 0))
        for p in chimpun(s):
            piezas.append((p, 'pie', 0))
    for ob, tipo, lado in piezas:
        if tipo:
            asignar_pesos(ob, tipo)  # con el brazo recto
        if lado:
            a_pose(ob, lado)
    cuerpo = piezas[0][0]
    activar(cuerpo)
    for ob, _, _ in piezas[1:]:
        ob.select_set(True)
    bpy.ops.object.join()
    cuerpo.name = 'Cuerpo'
    cuerpo.data.name = 'cuerpo'
    uv_camiseta(cuerpo)
    arm = esqueleto()
    arm['apose_grados'] = math.degrees(APOSE)  # Three lo lee para compensar la postura en A
    cuerpo.parent = arm
    mod = cuerpo.modifiers.new('Esqueleto', 'ARMATURE')
    mod.object = arm
    cab = cabeza()
    pelos = cabellos(cab) + barbas(cab)
    print('pelo y barba:', ', '.join('%s %d' % (o.name, len(o.data.polygons)) for o in pelos))
    print('cuerpo: caras', len(cuerpo.data.polygons), '| cabeza: caras', len(cab.data.polygons))
    if exportar:
        exportar_glb()


def exportar_glb():
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in bpy.data.objects:
        if o.name in ('Cuerpo', 'Esqueleto', 'Cabeza') or o.name.startswith(('pelo_', 'barba_')):
            o.hide_set(False)  # un objeto oculto no se exporta
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=SALIDA, export_format='GLB', use_selection=True, export_skins=True,
                              export_animations=False, export_apply=False, export_yup=True, export_texcoords=True,
                              export_normals=True, export_extras=True)
    print('exportado', SALIDA, os.path.getsize(SALIDA), 'bytes')
