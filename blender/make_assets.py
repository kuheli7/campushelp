"""Generate the instanced campus meshes, round-trip the GLB and render a lineup.
Run in Blender 5.3 with --background --factory-startup --python blender/make_assets.py
"""
import bpy
import json
import math
import random
import struct
import zlib
from math import cos, sin, pi, tau, sqrt
from pathlib import Path
from mathutils import Vector as V
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public/models/assets.glb'
OUT.parent.mkdir(parents=True, exist_ok=True)
UP = V((0, 0, 1))
bpy.ops.wm.read_factory_settings(use_empty=True)


def image(name, pixels):
    # Supply original PNG bytes to glTF without a colour-space conversion.
    h, w = pixels.shape[:2]
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', w, h, 8, 6, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(b''.join(b'\0' + row.tobytes() for row in pixels), 9))
           + chunk(b'IEND', b''))
    im = bpy.data.images.new(name, width=w, height=h, alpha=True)
    im.filepath_raw = str(HERE / (name + '.png'))
    im.source = 'FILE'
    im.pack(data=png, data_len=len(png))
    return im


def foliage():
    """Paint a forked spray. Each blade has a curved spine and two shaded halves."""
    rng = random.Random(108)
    rand = rng.uniform
    rgba = np.full((512, 512, 4), (177, 192, 161, 0), dtype=np.uint8)
    def stroke(a, b, width, light, twig=False):
        x, y = a
        dx, dy = b[0]-x, b[1]-y
        length = math.hypot(dx, dy)
        pad = width * 1.5 + 2
        i, j = max(0, int(min(x,b[0])-pad)), max(0, int(min(y,b[1])-pad))
        tile = rgba[j:int(max(y,b[1])+pad), i:int(max(x,b[0])+pad)]
        yy, xx = np.indices(tile.shape[:2])
        t = ((xx+i-x)*dx + (yy+j-y)*dy) / length**2
        s = ((yy+j-y)*dx - (xx+i-x)*dy) / length
        if twig:
            mask = (t >= 0) & (t <= 1) & (abs(s) < width*(1-.7*t))
            tile[mask] = [124, 125, 94, 255]
            return
        arch = np.sin(np.clip(t,0,1)*pi)
        s = s/width + arch*rand(-.45,.45)
        mask = (abs(s) < arch**.84*(1.08-.23*t+.023*np.sin(54*t))) & (t>0) & (t<1)
        ribs = np.sin((t-.24*abs(s))*45)
        value = light + 19*t - 12*abs(s) + np.sign(s)*rand(-14,14) + 5*ribs + 26*(abs(s)<.045)
        tile[mask,:3] = np.clip(value[mask,None]*[.94,1,.87], 0,255)
        tile[mask,3] = 255

    def polar(p, theta, length):
        return (p[0]+sin(theta)*length, p[1]-cos(theta)*length)
    base = (252,481)
    sprays = []
    for angle, distance, start in [(-1.27,162,65),(1.29,160,58),(-.96,185,139),
                                   (1.01,181,150),(-.56,165,218),(.64,154,225),(0,155,257)]:
        root = polar(base, .022, start)
        end = polar(root, angle, distance)
        stroke(root, end, 2.8, 0, True)
        for side in (-1,1):
            for k in range(3):
                q = polar(root, angle, distance*(.19+.265*k+rand(-.05,.05)))
                sprays.append((q, angle+side*rand(.55,1.09), rand(48,83)))
        sprays.append((polar(root, angle, distance*.78),angle,64))
    stroke(base, polar(base,.022,295), 4, 0, True)
    for root, angle, length in sprays:
        def limit(p, theta, d):
            for _ in range(18):
                x,y = polar(p, theta, d)
                if 14<x<498 and 14<y<498:
                    break
                d *= .84
            return (x,y)
        end = limit(root, angle, length)
        stroke(root, end, 1.7, 0, True)
        shade = rand(151,209)
        for k in range(9):
            t = .09+k*.11
            p = tuple(a+(b-a)*t for a,b in zip(root,end))
            theta = angle + ((-1)**k * rand(.58,1.32) if k<8 else 0)
            tip = limit(p,theta,rand(35,61))
            stroke(p,tip,math.dist(p,tip)*rand(.175,.28),shade+rand(-11,11))
    return image('Leaf spray',rgba)


def bark():
    rng = np.random.default_rng(102)
    y,x = np.indices((512,512))/512.
    def noise(w,h,u=x):
        grid = rng.random((h,w))-.5
        i,j = np.floor(u*w).astype(int), np.floor(y*h).astype(int)
        a,b = u*w-i,y*h-j
        a,b = a*a*(3-2*a),b*b*(3-2*b)
        def row(r):
            return grid[r%h,i%w]*(1-a)+grid[r%h,(i+1)%w]*a
        return row(j)*(1-b)+row(j+1)*b
    u = x+.057*noise(6,4)+.014*noise(26,11)+.007*noise(68,47)+.003*noise(177,136)
    ridges = noise(43,6,u)+.42*noise(90,13,u)+.18*noise(128,28,u)
    cracks = np.clip(1-abs(ridges)*13,0,1)
    grey = (114+45*noise(12,4,u)+38*noise(5,7)+31*noise(79,23,u)
            +32*noise(205,74,u)+24*noise(512,512)+20*np.abs(ridges)
            -46*cracks+14*np.roll(cracks,2,axis=1))
    rgba = np.full((512,512,4),255,dtype=np.uint8)
    rgba[:,:,:3] = np.clip(grey[:,:,None]*[1,.855,.714],0,255)
    return image('Fluted bark',rgba)


def material(name, tex=None, mask=False, color=(1,1,1,1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = color
    shader.inputs['Roughness'].default_value = .86
    m.use_backface_culling = not mask
    if tex:
        img = nodes.new('ShaderNodeTexImage')
        img.image = tex
        links.new(img.outputs['Color'],shader.inputs['Base Color'])
        if mask:
            cut = nodes.new('ShaderNodeMath')
            cut.operation = 'GREATER_THAN'
            cut.inputs[1].default_value = .5
            links.new(img.outputs['Alpha'],cut.inputs[0])
            links.new(cut.outputs[0],shader.inputs['Alpha'])
    return m


wood = material('Bark',bark())
leaves = material('Sprays',foliage(),True)
white = material('Tint')
shoes = material('Tint with shoes')
shoes.node_tree.links.new(shoes.node_tree.nodes.new('ShaderNodeVertexColor').outputs[0],
                          shoes.node_tree.nodes['Principled BSDF'].inputs[0])
limits = {}


class Mesh:
    def __init__(self):
        self.verts, self.faces, self.uv, self.normals, self.colors = [], [], [], [], []
        self.tone = 1.

    def add(self, v):
        self.colors.append(self.tone)
        self.verts.append(V(v))
        return len(self.verts)-1

    def face(self, indices, coords=None):
        self.faces.append(tuple(indices))
        if coords:
            self.uv.extend(coords)

    def join(self, a, b, cap=False):
        for j in range(len(a)):
            k = (j+1)%len(a)
            self.face((a[j],a[k],b[k],b[j]))
        if cap:
            self.face(a[::-1])
            self.face(b)

    def finish(self, name, mat, budget, origin=(0,0,0)):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([v-V(origin) for v in self.verts],[],self.faces)
        mesh.materials.append(mat)
        mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
        if self.uv:
            layer = mesh.uv_layers.new()
            layer.data.foreach_set('uv',np.asarray(self.uv,dtype='f').ravel())
        if self.normals:
            mesh.normals_split_custom_set_from_vertices(self.normals)
        if mat == shoes:
            attr = mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
            for v,c in zip(attr.data,self.colors):
                v.color = (c,c,c,1)
        mesh.update()
        obj = bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.location = origin
        n = len(mesh.loop_triangles)
        print(name,n,'/',budget)
        assert n <= budget, (name,n)
        limits[name] = budget
        return obj


def radial(angle):
    return V((cos(angle),sin(angle),0))


def tree(kind, height, width, seed):
    rng = random.Random(seed)
    rand = rng.uniform
    trunk, crown = Mesh(), Mesh()
    broad, slim = kind=='a', kind=='c'
    centre = UP * (5.65 if broad else 5.45 if slim else 4.48)
    def limb(path, sides):
        prev, across, v = None, None, rand(0,1)
        u = rand(0,1)
        for i,(point,r) in enumerate(path):
            axis = (path[min(i+1,len(path)-1)][0]-path[max(i-1,0)][0]).normalized()
            if across is None:
                across = axis.cross(V((.33,1,0))).normalized()
            second = axis.cross(across).normalized()
            across = second.cross(axis)
            ring = [trunk.add(point+r*rand(.91,1.09)*(cos(j*tau/sides)*across+
                                                     sin(j*tau/sides)*second)) for j in range(sides)]
            if prev:
                next_v = v+(point-path[i-1][0]).length/3.3
                for j in range(sides):
                    k = (j+1)%sides
                    x1,x2 = u+.9*j/sides,u+.9*(j+1)/sides
                    trunk.face((prev[j],prev[k],ring[k],ring[j]),[(x1,v),(x2,v),(x2,next_v),(x1,next_v)])
                v = next_v
            prev = ring
        if sides>3:
            trunk.face(ring,[(.5+.18*cos(tau*j/sides),.5+.18*sin(tau*j/sides)) for j in range(sides)])

    def head(tip, spread, count, card):
        # Stratified shells of sprays, with varied inclination and a common
        # crown normal field independent of each card's plane.
        spin = rand(0,tau)
        for i in range(count):
            z = 2*(i+.5)/count-1
            direction = radial(i*2.39996+spin)*sqrt(1-z*z) + UP*z
            card_scale = card*(.77 if slim else .79)
            p = tip + V([a*b for a,b in zip(direction,spread)])*rand(.31,1.17)
            out = (p-centre).normalized()
            if slim:
                out = V((p.x,p.y,.18*(p.z-centre.z))).normalized()
            n = (direction*.44+out*.26+radial(rand(0,tau))*.67+UP*rand(-.73,.73)).normalized()
            if n.dot(out)<0:
                n = -n
            across = n.cross(UP).normalized()
            along = n.cross(across)
            angle = rand(-1,1) if slim else rand(-pi,pi)
            u = (across*cos(angle)+along*sin(angle))*rand(.37,.58)*card_scale
            v = n.cross(u).normalized()*rand(.43,.65)*card_scale*(1.36 if slim else 1.)
            if not slim and v.dot(p-tip)<0:
                u,v = -u,-v
            ids = []
            for a,b in ((-1,-1),(1,-1),(1,1),(-1,1)):
                pos = p+a*u+b*v
                ids.append(crown.add(pos))
                normal = pos-centre
                if slim:
                    normal.z *= .2
                crown.normals.append(normal.normalized())
            crown.face(ids,[(0,0),(1,0),(1,1),(0,1)])

    R = .165 if slim else .345 if broad else .265
    top = 9.37 if slim else 6.32 if broad else 5.81
    def axis(z):
        return V((sin(z*1.34)*R*.57,z*.029 if not slim else .018*sin(z),z))
    path = [(axis(top*t),R*r) for t,r in [(0,1.63),(.055,1.11),(.22,.93),(.39,.84),
                                           (.57,.60),(.75,.33),(1,.061)]]
    limb(path,8)
    for i in range(5):
        d = radial(i*2.4)
        end = d*R*rand(2.1,3.2)
        limb([(UP*R*1.99+d*R*.42,R*.52),(end*.57+UP*R*.4,R*.41),(end+UP*.016,.013)],4)
    if slim:
        for i in range(27):
            z = 1.46+.277*i
            a = i*2.4
            d = radial(a)
            r = (.95+.09*sin(i*.83))*(1-.70*(z/9.4)**2.4)
            tip = axis(z)+d*r + UP*rand(.07,.41)
            limb([(axis(z),.057*(1-z/14)),(axis(z)+d*r*.57+UP*.44,.029),(tip,.009)],4)
            head(tip,(.45*r,.45*r,.78),24,.54+.67*r)
        head(axis(top),(.16,.16,.54),48,.60)
    else:
        for i in range(6):
            angle = i*2.4+.4
            d,side = radial(angle),radial(angle+pi/2)
            z = (1.96 if broad else 1.46) + i*.39
            start = axis(z)
            length = (3.96 if broad else 2.51)*rand(.87,1.06)
            fork = start+d*.36*length+UP*rand(1.18,1.52)
            end = d*length+UP*((4.83 if broad else 3.38)+.27*i+rand(-.31,.26))
            bend = fork.lerp(end,.52)+side*rand(-.41,.41)-UP*.22
            limb([(start,.58*R),(start.lerp(fork,.48)-d*.19,.49*R),
                  (fork,R*.39),(bend,R*.23),(end,.025)],5)
            size = 1.55 if broad else 1.23
            head(end,(size*.79,size*.73,size*.49 if broad else size*.72),28 if broad else 32,size)
            for j in (-1,1,0):
                origin = bend if j==1 else fork
                endpoint = (end + side*length*j*rand(.29,.48)-d*length*(.19 if j else .54)
                            + UP*(rand(-.53,.4) if j else rand(.64,1.21)))
                mid = origin.lerp(endpoint,.56) + side*rand(-.22,.22) - UP*.19
                limb([(origin,R*.24),(mid,.046),(endpoint,.012)],3)
                head(endpoint,(size*.77,size*.72,size*.42 if broad else size*.73),24,size*.93)
        if broad:
            head(axis(top),(1.55,1.68,.88),60,1.62)
            for side in (-1,1):
                head(axis(top-.36)+V((-.37,side*2.08,0)),(.82,.76,.64),18,1.59)
        else:
            head(axis(top),(1.43,1.44,1.01),72,1.56)
    points = np.array(crown.verts)
    sx,sy = width/np.ptp(points[:,:2],axis=0)
    sz = height/points[:,2].max()
    for group in (trunk,crown):
        for v in group.verts:
            v.x *= sx
            v.y *= sy
            v.z = max(0,v.z*sz)
    for n in crown.normals:
        n.y *= sx/sy
        n.z *= sx/sz
        n.normalize()
    trunk.finish('tree_'+kind+'_wood',wood,700)
    crown.finish('tree_'+kind+'_leaves',leaves,1400)


for args in [('a',8,10,138),('b',7,7,427),('c',10,3,671)]:
    tree(*args)


# The figures face Blender -Y. Profile dimensions are half-width, half-depth,
# followed by lateral and forward offsets. Lengths are metres.
def point(x,front,z):
    return V((x,-front,z))


def loft(mesh, rows, sides, shape=None, caps=(True,True), phase=0):
    rings = []
    for i,row in enumerate(rows):
        z,w,d,x,f = row
        ring = []
        for j in range(sides):
            a = j*tau/sides + phase
            p = point(x+w*sin(a),f+d*cos(a),z)
            if shape:
                p = shape(p,a,i)
            ring.append(mesh.add(p))
        if rings:
            mesh.join(rings[-1],ring)
        rings.append(ring)
    if caps[0]:
        mesh.face(rings[0][::-1])
    if caps[1]:
        mesh.face(rings[-1])
    return rings


def student():
    skin = Mesh()
    # A closer spacing across the centre of the face defines the bridge,
    # alae, brow and chin without separate intersecting nose geometry.
    profile = [
        (1.466,.028,.034,.066,.000),
        (1.486,.054,.066,.038,.005),
        (1.503,.067,.078,.023,.010),
        (1.529,.072,.082,.017,.005),
        (1.540,.074,.087,.016,.024),
        (1.566,.077,.089,.013,.014),
        (1.578,.078,.099,.012,.001),
        (1.611,.078,.095,.009,.000),
        (1.644,.073,.085,.008,.000),
        (1.670,.054,.064,.007,.000),
        (1.683,.030,.037,.007,.000)]
    def face(p,a,i):
        z,w,d,f,nose = profile[i]
        j = round(a*14/tau)
        angle = [0,.14,.47,1.02,1.58,2.08,2.61,pi][min(j,14-j)]
        c = cos(angle)
        p = point(w*sin(angle)*(1 if j<=7 else -1),
                  f+d*c+(nose if j==0 else .002 if min(j,14-j)==1 else 0),z)
        if i in (0,1,2):
            p.z += (1-c)*[.024,.015,.008][i]
        if i==5 and .55<c<.98:
            p.y += .002
        if i==4 and .4<c<.98:
            p.y -= .004
        return p
    # Short rows across the front put the remaining triangles into a lip
    # crease and the lower eyelids instead of the hidden back of the skull.
    detail = {
        3: [(1.507, (.108,.107,.097)), (1.513, (.112,.111,.098))],
        5: [(1.551, (.121,.108,.099)), (1.560, (.116,.102,.094))],
    }
    for i in range(len(profile)):
        ring = [skin.add(face(None,j*tau/14,i)) for j in range(14)]
        if i==0:
            skin.face(ring[::-1])
        elif i not in detail:
            skin.join(prev,ring)
        else:
            for j in range(3,11):
                skin.face((prev[j],prev[j+1],ring[j+1],ring[j]))
            last = prev[-3:] + prev[:4]
            for h,depths in detail[i]:
                row = [skin.add(point((.013 if i==3 else .016)*j,depths[abs(j)],h))
                       for j in range(-2,3)]
                nxt = [prev[-3],*row,prev[3]]
                for k in range(6):
                    indices = [last[k],last[k+1],nxt[k+1],nxt[k]]
                    skin.face(dict.fromkeys(indices))
                last = nxt
            upper = ring[-3:] + ring[:4]
            for k in range(6):
                skin.face((last[k],last[k+1],upper[k+1],upper[k]))
        prev = ring
    skin.face(ring)
    loft(skin,[(1.365,.067,.066,0,.003),(1.515,.051,.057,0,.006)],8)
    for s in (-1,1):
        loft(skin,[(1.518,.009,.009,s*.073,.005),(1.55,.014,.019,s*.078,.003),
                   (1.576,.009,.012,s*.077,.001)],5)
        # Slightly bent elbow and turned-in wrist.
        loft(skin,[(.736,.011,.017,s*.227,.080),(.777,.024,.043,s*.233,.075),
                   (.824,.024,.036,s*.236,.069),(.859,.025,.031,s*.237,.053),
                   (.945,.034,.043,s*.244,.025),(1.031,.044,.049,s*.243,-.003),
                   (1.083,.038,.043,s*.239,-.019),(1.159,.047,.052,s*.225,-.009),
                   (1.269,.05,.061,s*.206,.003)],7,phase=.18)
        loft(skin,[(.766,.009,.01,s*.212,.118),(.814,.017,.021,s*.226,.096)],5)
    skin.finish('person_skin',white,700)

    for long in (False,True):
        hair = Mesh()
        def style(p,a,i):
            c = cos(a)
            # Short temples, a swept fringe and a longer nape.
            rim = [1.623,1.624,1.605,1.568,1.566,1.523,1.509,1.508]
            k = round(a*14/tau)
            p.z += (rim[min(k,14-k)]-1.58)*[1,.78,.43,.11,0,0][i]
            p.z += .009*sin(a*3+.35)*max(0,c)*[1,.77,.45,.13,0,0][i]
            p.x += (.011 if long else -.014)*[0,.07,.5,1,.92,.66][i]
            if i<2 and c<.6:
                p.y += .006
            return p
        loft(hair,[(1.58,.073,.101,0,.008),(1.60,.089,.114,0,.007),
                   (1.636,.091,.113,0,.004),(1.669,.075,.092,0,.006),
                   (1.692,.048,.061,0,.006),(1.70,.021,.026,0,.012)],14,style)
        if long:
            def ends(p,a,i):
                p.z += (.02*sin(3*a)+.012*cos(5*a))*(1-i/4)
                if cos(a)>.12:
                    p.y += .033*cos(a)
                return p
            loft(hair,[(1.289,.085,.043,0,-.121),(1.379,.115,.093,0,-.067),
                       (1.479,.093,.081,0,-.04),(1.568,.091,.079,0,-.033),
                       (1.633,.084,.08,0,-.025)],12,ends)
            loft(hair,[(1.37,.011,.015,-.101,.043),(1.47,.022,.025,-.084,.024),
                       (1.594,.016,.022,-.073,.035)],4)
        else:
            for s in (-1,1):
                loft(hair,[(1.552,.005,.01,.074*s,.036),(1.594,.015,.038,.072*s,.035),
                           (1.63,.009,.026,.073*s,.022)],6)
            loft(hair,[(1.61,.012,.013,-.045,.092),(1.635,.053,.023,-.023,.09),
                       (1.657,.062,.032,-.012,.075),(1.677,.036,.019,.012,.057)],8)
        hair.finish('hair_long' if long else 'hair_short',white,300)

    shirt = Mesh()
    def folds(p,a,i):
        p.y += (.004*sin(5*a+.45*i)+.004*cos(8*a))*(1-i/9)
        p.z += .007*sin(4*a-.6)*(1-i/9)
        if i==7:
            p.z -= .023*abs(sin(a))
        return p
    loft(shirt,[(.871,.187,.139,0,-.005),(.883,.19,.144,0,-.005),
                (.959,.172,.118,0,0),(1.016,.164,.108,0,.001),
                (1.108,.151,.104,0,.001),(1.21,.178,.124,0,.006),
                (1.295,.197,.122,0,.007),(1.384,.205,.097,0,0),
                (1.407,.112,.084,0,.001),(1.411,.066,.069,0,.002)],12,folds)
    for s in (-1,1):
        def sleeve(p,a,i):
            p.z += s*sin(a)*[.013,.013,.006,-.017,-.014][i]
            return p
        loft(shirt,[(1.147,.063,.071,.225*s,-.006),(1.165,.065,.074,.223*s,-.006),
                    (1.273,.072,.085,.204*s,.001),(1.348,.062,.078,.187*s,0),
                    (1.377,.038,.053,.165*s,0)],9,sleeve)
    # Turned-down polo collar with two pointed tips.
    def collar(p,a,i):
        if i==0:
            p.z -= .062*max(cos(a),0)**5
            p.y -= .037*max(cos(a),0)**4
            if abs(sin(a))<.01 and cos(a)>0:
                p.z += .048
                p.y += .018
        return p
    loft(shirt,[(1.40,.1,.095,0,0),(1.436,.073,.076,0,.001),
                (1.429,.062,.065,0,.003)],14,collar,caps=(False,False))
    loft(shirt,[(1.302,.014,.004,0,.126),(1.35,.014,.006,0,.112),
                (1.389,.012,.009,0,.087)],4,phase=pi/4)
    shirt.finish('person_torso',white,500)

    for s,side in [(1,'left'),(-1,'right')]:
        hip = point(s*.091,0,.91)
        leg = Mesh()
        loft(leg,[(.091,.065,.076,s*.106,-.016),(.118,.069,.08,s*.105,-.012),
                  (.164,.059,.071,s*.104,-.018),(.325,.071,.081,s*.101,-.018),
                  (.462,.067,.078,s*.099,.006),(.522,.075,.084,s*.098,.012),
                  (.692,.085,.097,s*.094,.004),(.811,.091,.098,s*.085,-.004),
                  (.928,.081,.067,s*.078,-.003)],8,phase=pi/8)
        leg.tone = .19
        def shoe(p,a,i):
            p.x += s*(p.y*-.08)
            if i==2:
                p.z -= .017*cos(a)
            return p
        loft(leg,[(0,.059,.139,s*.106,.044),(.024,.062,.142,s*.106,.044),
                  (.067,.061,.137,s*.106,.042),(.118,.051,.082,s*.106,-.009)],
                  8,shoe)
        leg.finish('person_leg_'+side,shoes,200,hip)
        print(side,'hip (glTF metres)',(round(hip.x,3),round(hip.z,3),0.))

    bag = Mesh()
    loft(bag,[(.941,.114,.054,0,-.162),(.98,.157,.093,0,-.168),
              (1.207,.154,.094,0,-.164),(1.322,.119,.073,0,-.141),
              (1.352,.079,.047,0,-.129)],6,phase=pi/6)
    loft(bag,[(.981,.117,.037,0,-.241),(1.117,.114,.042,0,-.239)],6,phase=pi/6)
    for s in (-1,1):
        path = [(.11,-.147,1.292),(.114,-.024,1.404),(.115,.071,1.38),
                (.118,.113,1.282),(.145,.067,1.118),(.163,-.039,1.075),(.14,-.132,1.071)]
        prev = None
        for i,(x,f,z) in enumerate(path):
            a,b = path[max(i-1,0)],path[min(i+1,len(path)-1)]
            n = point(0,a[2]-b[2],b[1]-a[1]).normalized()
            ring = [bag.add(point(s*x+dx,f,z)+n*t) for dx,t in
                    [(.021,.009),(-.021,.009),(0,-.009)]]
            if prev:
                bag.join(prev,ring)
            prev = ring
    bag.finish('person_bag',white,150)


student()


bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',export_yup=True,
                          export_animations=False,export_skins=False,export_morph=False,
                          export_image_format='AUTO',export_vertex_color='ACTIVE',
                          export_draco_mesh_compression_enable=False,
                          export_meshopt_compression_enable=False)
raw = OUT.read_bytes()
length, = struct.unpack_from('<I',raw,12)
doc = json.loads(raw[20:20+length])
print('GLB bytes',len(raw))
assert raw[:4] == b'glTF'
assert not any('compression' in ext for ext in doc.get('extensionsUsed',[]))

assert len(raw)<3_000_000 and not doc.get('skins') and not doc.get('animations')
assert len(doc['images']) == 2 and all('bufferView' in i for i in doc['images'])
for im in doc['images']:
    view = doc['bufferViews'][im['bufferView']]
    start = 28 + length + view.get('byteOffset',0)
    assert im['mimeType']=='image/png' and struct.unpack_from('>II',raw,start+16)==(512,512)
assert len(doc['nodes']) == len(doc['meshes']) == len(limits) == 13
for node in doc['nodes']:
    assert not {'matrix','scale','rotation','children'}.intersection(node)
    primitives = doc['meshes'][node['mesh']]['primitives']
    assert len(primitives)==1 and not primitives[0].get('extensions')
    prim = primitives[0]
    assert 'NORMAL' in prim['attributes']
    mat = doc['materials'][prim['material']]
    if 'leg' in node['name']:
        assert 'COLOR_0' in prim['attributes']
    if node['name'].endswith('leaves'):
        assert mat['name']=='Sprays' and mat['alphaMode']=='MASK' and mat['doubleSided']
    if not node['name'].startswith('tree'):
        pbr = mat['pbrMetallicRoughness']
        assert 'baseColorTexture' not in pbr and pbr.get('baseColorFactor',[1]*4)==[1]*4

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(OUT),import_shading='NORMALS')
parts = {o.name:o for o in bpy.context.scene.objects}
assert parts.keys()==limits.keys()
for key,target in [('tree_a', (10,8,10)), ('tree_b',(7,7,7)), ('tree_c',(3,10,3)),
                   ('person',(None,1.7,None))]:
    verts = np.array([obj.matrix_world @ v.co for name,obj in parts.items()
                      if name.startswith(key) or (key=='person' and name.startswith('hair'))
                      for v in obj.data.vertices])
    assert abs(verts[:,2].min()) < 1e-5
    for actual,wanted in zip(np.ptp(verts,axis=0)[[0,2,1]],target):
        assert wanted is None or abs(actual-wanted)<1e-4
print('Reloaded GLB, glTF XYZ in metres')
print('Object             Tris   Dimensions          Origin')
for name,obj in sorted(parts.items()):
    tri = len(obj.data.loop_triangles)
    assert tri<=limits[name] and len(obj.material_slots)==1
    x,y,z = obj.dimensions
    a,b,c = obj.location
    print(f'{name:18} {tri:4}   {x:.3f} {z:.3f} {y:.3f}   {a:.3f} {c:.3f} {-b+0.:.3f}',flush=True)


def tint(obj, rgb):
    mat = obj.active_material.copy()
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = mat
    nodes,links = mat.node_tree.nodes,mat.node_tree.links
    shader = next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    base = shader.inputs['Base Color']
    if base.is_linked:
        mix = nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1
        mix.inputs[2].default_value = (*rgb,1)
        links.new(base.links[0].from_socket,mix.inputs[1])
        links.new(mix.outputs[0],base)
    else:
        base.default_value = (*rgb,1)


def figure(x,y,yaw,long,shirt,pants,skin,pack,stride):
    # Keep the lowest point of a swung shoe on the walk.
    foot_z = min(.91+v.co.z*cos(stride)-abs(v.co.y*sin(stride))
                 for v in parts['person_leg_left'].data.vertices)
    for name,o in parts.items():
        if name.startswith('tree') or (name.startswith('hair') and long!=(name=='hair_long')):
            continue
        copy = o.copy()
        bpy.context.collection.objects.link(copy)
        copy.rotation_mode = 'XYZ'
        copy.rotation_euler.z = yaw
        copy.location = V((x,y,-foot_z-.003)) + copy.rotation_euler.to_matrix()@o.location
        if 'leg' in name:
            copy.rotation_euler.x = stride*(1 if 'left' in name else -1)
        tint(copy,shirt if 'torso' in name else pants if 'leg' in name else
             skin if 'skin' in name else pack if 'bag' in name else (.031,.016,.013))


for key,x,y,color in [('a',-7.19,4.1,(.37,.63,.14)),('b',1.92,5.1,(.20,.46,.136)),
                      ('c',11.63,5.4,(.29,.51,.105))]:
    for end in ['wood','leaves']:
        obj = parts['tree_'+key+'_'+end]
        obj.location = (x,y,0)
        if end=='leaves':
            tint(obj,color)

navy = (.038,.063,.106)
brown = (.386,.171,.095)
tan = (.558,.279,.153)
figure(1.055,-17.04,-.81,False,(.123,.377,.453),navy,brown,(.109,.051,.026),.012)
figure(-3.00,-12.35,1.02,True,(.765,.352,.088),(.064,.121,.179),tan,navy,.21)
figure(-1.38,-13.25,-.77,False,(.74,.77,.72),(.17,.107,.079),brown,(.071,.134,.123),.016)
figure(-.56,-10.75,2.53,True,(.534,.129,.073),navy,tan,(.205,.10,.043),.243)
for name,o in parts.items():
    if not name.startswith('tree'):
        o.hide_render = True


def plane(name,y,w,d,z,col):
    bpy.ops.mesh.primitive_plane_add(size=2,location=(0,y,z))
    obj = bpy.context.object
    obj.scale=(w,d,1)
    obj.data.materials.append(material(name,color=(*col,1)))
    return obj


ground = plane('Lawn',0,160,160,-.012,(.225,.348,.122))
walk = plane('Sandstone',-18,40,11,-.003,(.52,.471,.391))
plane('Edging',-7.12,40,.12,.002,(.679,.634,.55))
# Preview-only paving joints and lawn variation. No scenery is exported.
def paving(obj, grass=False):
    tree = obj.active_material.node_tree
    geo = tree.nodes.new('ShaderNodeNewGeometry')
    tex = tree.nodes.new('ShaderNodeTexNoise' if grass else 'ShaderNodeTexBrick')
    tree.links.new(geo.outputs['Position'],tex.inputs[0])
    if grass:
        tex.inputs['Scale'].default_value=6
        tex.inputs['Detail'].default_value=5
        ramp = tree.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color=(.042,.10,.016,1)
        ramp.color_ramp.elements[1].color=(.401,.524,.14,1)
        tree.links.new(tex.outputs[0],ramp.inputs[0])
        output = ramp.outputs[0]
    else:
        tex.inputs['Scale'].default_value=.535
        tex.inputs['Mortar Size'].default_value=.0016
        tex.inputs['Mortar Smooth'].default_value=.82
        tex.inputs['Color1'].default_value=(.46,.415,.345,1)
        tex.inputs['Color2'].default_value=(.55,.506,.436,1)
        tex.inputs['Mortar'].default_value=(.27,.249,.216,1)
        output = tex.outputs[0]
    tree.links.new(output,tree.nodes['Principled BSDF'].inputs[0])


paving(walk)
paving(ground,True)
scene = bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.cycles.max_bounces=3
scene.cycles.transparent_max_bounces=48
scene.render.resolution_x,scene.render.resolution_y=1600,900
scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Daylight')
scene.world.use_nodes=True
world = scene.world.node_tree
background = world.nodes.get('Background')
background.inputs[0].default_value=(.68,.81,1.,1)
background.inputs[1].default_value=.89
# Pale near the horizon and blue overhead.
sky = world.nodes.new('ShaderNodeTexCoord')
xyz = world.nodes.new('ShaderNodeSeparateXYZ')
ramp = world.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = (1.45,1.78,2.10,1)
ramp.color_ramp.elements[1].color = (.195,.47,.88,1)
ramp.color_ramp.elements[1].position = .39
world.links.new(sky.outputs['Normal'],xyz.inputs[0])
invert = world.nodes.new('ShaderNodeMath')
invert.operation='MULTIPLY'
invert.inputs[1].default_value=-1
world.links.new(xyz.outputs['Z'],invert.inputs[0])
world.links.new(invert.outputs[0],ramp.inputs[0])
world.links.new(ramp.outputs[0],background.inputs[0])
bpy.ops.object.light_add(type='SUN',location=(-9,-3,9))
sun=bpy.context.object
sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
sun.data.energy=4.26
sun.data.color=(1,.874,.70)
sun.data.angle=.11
bpy.ops.object.camera_add(location=(0,-21,.915),rotation=(pi/2+.047,0,0))
scene.camera=bpy.context.object
scene.camera.data.lens=31
scene.render.image_settings.file_format='PNG'
scene.render.filepath=str(HERE/'preview.png')
bpy.ops.render.render(write_still=True)
