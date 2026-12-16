# Jugador de eSport Deggy: el futbolista Ch38 de Mixamo tal cual (cara, pelo, cuerpo, uniforme y chimpunes con sus texturas).
# Uso (sin abrir Blender):
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python herramientas/blender/jugador_ch38.py
# Los materiales salen con nombres ch38_* para que el juego sepa cuáles teñir con los colores del equipo
# (camiseta, short, medias; la tela de Ch38 es blanca). Usa las animaciones de jugador_mixamo.py.
# Sale public/modelos/jugador.glb y herramientas/blender/jugador_ch38.blend.
import bpy, os, sys
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jugador_mixamo as base  # noqa: E402  (reusa importar, animaciones y purgar)

CH38 = 'Ch38_nonPBRRRRRRRRRRRRRRRR.fbx'
BLEND = os.environ.get('JUGADOR_BLEND') or os.path.join(base.RAIZ, 'herramientas', 'blender', 'jugador_ch38.blend')
# los gestos "Happy" ya no se usan en el juego (movían los brazos raro)
for quitar in ('Happy.fbx', 'Happy Hand Gesture.fbx', 'Happy Hand Gesture2.fbx'):
    base.ANIMS.pop(quitar, None)

# pieza de Ch38 -> material que lee el juego
MATERIAL = {'Body': 'ch38_piel', 'Shirt': 'ch38_camiseta', 'Shorts': 'ch38_short', 'Socks': 'ch38_medias',
            'Shoes': 'ch38_botin', 'Hair': 'ch38_pelo', 'Eyelashes': 'ch38_pestanas'}
PEINADOS = os.environ.get('PEINADOS_SALIDA') or os.path.join(base.RAIZ, 'public', 'modelos', 'peinados.glb')


def peinados():
    # Peinados y barbas del jugador anterior (en unidades de su cabeza) → public/modelos/peinados.glb.
    # Devuelve la caja de esa cabeza para encajar las piezas en la de Ch38.
    base.limpiar()
    antes = set(bpy.data.objects)
    base.callado(bpy.ops.import_scene.gltf, filepath=base.CABEZA_VIEJA)
    nuevos = [o for o in bpy.data.objects if o not in antes]
    cab = next(o for o in nuevos if o.name.split('.')[0] == 'Cabeza')
    vs = [v.co for v in cab.data.vertices]
    caja = (Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)]))
    piezas = []
    for o in nuevos:
        if o.type == 'MESH' and o.name.split('.')[0].startswith(('pelo_', 'barba_')):
            o.parent = None
            o.matrix_world = Matrix.Identity(4)  # el juego las usa en las unidades de la cabeza, sin mover
            o.hide_set(False)
            piezas.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in piezas:
        o.select_set(True)
    base.callado(bpy.ops.export_scene.gltf, filepath=PEINADOS, export_format='GLB', use_selection=True,
                 export_materials='NONE', export_animations=False, export_skins=False, export_yup=True)
    print('peinados', len(piezas), os.path.getsize(PEINADOS), 'bytes')
    return caja


def marco_cabeza(arm, body, caja_vieja):
    # Marco invisible colgado del hueso Head: lleva la cabeza vieja (unidades) al tamaño de la de Ch38.
    # El juego pone ahí peinados, barbas y adornos, sin tocar el modelo.
    g = {gr.index: gr.name for gr in body.vertex_groups}
    pts = []
    for v in body.data.vertices:
        if not v.groups:
            continue
        top = max(v.groups, key=lambda e: e.weight)
        p = body.matrix_world @ v.co
        if g[top.group].endswith('Head') and p.z > 1.565:
            pts.append(p)
    ch_min = Vector([min(p[i] for p in pts) for i in range(3)])
    ch_max = Vector([max(p[i] for p in pts) for i in range(3)])
    v_min, v_max = caja_vieja
    esc = Vector([(ch_max[i] - ch_min[i]) / (v_max[i] - v_min[i]) for i in range(3)])
    centro_ch = (ch_min + ch_max) / 2
    centro_v = (v_min + v_max) / 2
    pos = Vector([centro_ch[i] - centro_v[i] * esc[i] for i in range(3)])
    # el juego arma el marco en su grupo de la cabeza (en el hueso Head, alineado con el modelo, ejes de Three: x, z, -y)
    head = arm.matrix_world @ arm.data.bones[base.P + 'Head'].head_local
    d = pos - head
    arm['marco_pos'] = [d.x, d.z, -d.y]
    arm['marco_esc'] = [esc.x, esc.z, esc.y]
    print('marco cabeza: caja Ch38', tuple(round(x, 3) for x in ch_min), tuple(round(x, 3) for x in ch_max),
          'pos', [round(v, 4) for v in arm['marco_pos']], 'escala', [round(v, 4) for v in arm['marco_esc']])


def importar():
    nuevos, acciones = base.importar_fbx(CH38)
    for a in acciones:
        bpy.data.actions.remove(a)
    arm = next(o for o in nuevos if o.type == 'ARMATURE')
    # mismo prefijo que las animaciones (Blender renombra también los grupos de vértices)
    for b in arm.data.bones:
        b.name = base.P + b.name.split(':')[-1]
    bpy.ops.object.select_all(action='DESELECT')
    for o in nuevos:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    piezas = {o.name.split('_')[-1].split('.')[0]: o for o in nuevos if o.type == 'MESH'}
    arm.name = 'Esqueleto'
    arm.data.name = 'esqueleto'
    if arm.animation_data:
        arm.animation_data.action = None
    return arm, piezas


def material_simple(nombre, imagen, alfa):
    # solo color (y alfa en el pelo): el juego usa luz simple, sin mapas de normales ni brillo
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = imagen
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if alfa:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.9
    return m


def armar(piezas):
    cuerpo_img = bpy.data.images['Ch12__mod__V01_01_Ch12_Body_Diffuse_1']
    pelo_img = bpy.data.images['file6']
    # texturas más livianas para el navegador
    cuerpo_img.scale(2048, 2048)
    pelo_img.scale(1024, 1024)
    cuerpo_img.name = 'ch38_cuerpo'
    pelo_img.name = 'ch38_pelo'
    mats = {}
    for parte, nombre in MATERIAL.items():
        if nombre not in mats:
            de_pelo = nombre in ('ch38_pelo', 'ch38_pestanas')
            mats[nombre] = material_simple(nombre, pelo_img if de_pelo else cuerpo_img, de_pelo)
        ob = piezas[parte]
        ob.data.materials.clear()
        ob.data.materials.append(mats[nombre])
    bpy.ops.object.select_all(action='DESELECT')
    for o in piezas.values():
        o.select_set(True)
    cuerpo = piezas['Body']
    bpy.context.view_layer.objects.active = cuerpo
    bpy.ops.object.join()
    cuerpo.name = 'Cuerpo'
    cuerpo.data.name = 'cuerpo'
    return cuerpo


def exportar(arm, cuerpo):
    os.makedirs(os.path.dirname(base.SALIDA), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    cuerpo.select_set(True)
    bpy.context.view_layer.objects.active = arm
    base.callado(bpy.ops.export_scene.gltf, filepath=base.SALIDA, export_format='GLB', use_selection=True, export_skins=True,
                 export_animations=True, export_animation_mode='ACTIONS', export_anim_single_armature=True,
                 export_reset_pose_bones=True, export_optimize_animation_size=True, export_force_sampling=True,
                 export_apply=False, export_yup=True, export_texcoords=True, export_normals=True, export_extras=True,
                 export_image_format='WEBP')
    print('exportado', base.SALIDA, os.path.getsize(base.SALIDA), 'bytes')


def construir(exportar_glb=True, anims=True):
    caja_vieja = peinados()
    base.limpiar()
    arm, piezas = importar()
    marco_cabeza(arm, piezas['Body'], caja_vieja)
    cuerpo = armar(piezas)
    arm['apose_grados'] = 90.0  # Mixamo viene en T
    arm['modelo'] = 'ch38'      # el juego usa su cara y su pelo, y no le pone la cabeza del juego
    if anims:
        base.animaciones(arm)
    print('cuerpo: caras', len(cuerpo.data.polygons))
    if exportar_glb:
        exportar(arm, cuerpo)
    return arm, cuerpo


if __name__ == '__main__' and bpy.app.background:
    construir()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    print('guardado', BLEND)
